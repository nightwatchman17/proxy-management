import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  findRoutineShiftPeriod,
  groupRoutineBlocks,
  planTeacherRoutineChanges,
  prepareTeacherRoutineWrite,
  computeTeacherStats,
} from './domain.js';

const readJson = (rel) => JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), 'utf8'));
const seedRoutines = readJson('../data/routines.json');
const seedTeachers = readJson('../data/teachers.json');
const timeMap = readJson('../data/timeMap.json');

const teachers = [
  { id: 't1', empId: '10001', name: 'Alice', active: true, subjects: ['Math'] },
  { id: 't2', empId: '10002', name: 'Bob', active: true, subjects: ['English'] },
];

const mkSlot = (id, teacherId, extra = {}) => ({
  id,
  teacherId,
  teacherName: teacherId === 't1' ? 'Alice' : 'Bob',
  day: 'Sunday',
  version: 'NDMSC',
  className: '8A',
  section: '',
  subject: 'Math',
  periodLabel: 'Period 1',
  startTime: timeMap.U['1'][0],
  endTime: timeMap.U['1'][1],
  room: '',
  ...extra,
});

test('findRoutineShiftPeriod resolves exact M/D/U bell times and custom-time periodLabel fallback', () => {
  assert.deepEqual(findRoutineShiftPeriod({ startTime: '09:00', endTime: '09:30' }, timeMap), { shift: 'M', period: 1, exact: true });
  assert.deepEqual(findRoutineShiftPeriod({ startTime: '12:10', endTime: '12:40' }, timeMap), { shift: 'D', period: 1, exact: true });
  assert.deepEqual(findRoutineShiftPeriod({ startTime: '09:50', endTime: '10:30' }, timeMap), { shift: 'U', period: 2, exact: true });
  const custom = findRoutineShiftPeriod({ startTime: '10:00', endTime: '10:45', periodLabel: 'Period 3' }, timeMap);
  assert.equal(custom.shift, null);
  assert.equal(custom.exact, false);
  assert.equal(custom.period, 3);
});

test('groupRoutineBlocks groups by (teacher, version, shift), preserves parallel cells and custom slots', () => {
  const routines = [
    mkSlot('s1', 't1', { day: 'Sunday', className: '8A' }),
    mkSlot('s2', 't1', { day: 'Sunday', className: '8B' }), // same day/period parallel
    mkSlot('s3', 't1', { day: 'Monday', periodLabel: 'Period 2', startTime: timeMap.U['2'][0], endTime: timeMap.U['2'][1], className: '9A' }),
    // Morning shift block for same teacher/version
    mkSlot('s4', 't1', { day: 'Sunday', periodLabel: 'Period 1', startTime: timeMap.M['1'][0], endTime: timeMap.M['1'][1], className: '7A' }),
    // JIDSC block for same teacher
    mkSlot('s5', 't1', { version: 'JIDSC', day: 'Sunday', className: '6A' }),
    // Custom-time slot
    mkSlot('s6', 't1', { version: 'JIDSC', day: 'Sunday', startTime: '15:00', endTime: '15:25', periodLabel: 'Period 7', className: '5C' }),
    // Other teacher
    mkSlot('s7', 't2', { day: 'Sunday', subject: 'English', className: '10A' }),
  ];
  const blocks = groupRoutineBlocks({ routines, teachers, timeMap });
  assert.equal(blocks.length, 5);
  const uBlock = blocks.find((b) => b.teacherId === 't1' && b.version === 'NDMSC' && b.shift === 'U');
  assert.ok(uBlock);
  assert.equal(uBlock.subject, 'Math');
  assert.equal(uBlock.count, 3);
  assert.equal(uBlock.cellMap.Sunday[1].length, 2, 'parallel slots in same cell are both kept');
  assert.equal(uBlock.cellMap.Monday[2][0].className, '9A');
  assert.deepEqual(uBlock.periods, [1, 2, 3, 4, 5, 6, 7]);

  const customBlock = blocks.find((b) => b.shift === 'CUSTOM');
  assert.ok(customBlock, 'custom-time slots are not dropped');
  assert.equal(customBlock.cellMap.Sunday[7][0].className, '5C');
});

test('every seed block round-trips through planner with zero errors and zero changes', () => {
  const blocks = groupRoutineBlocks({ routines: seedRoutines, teachers: seedTeachers, timeMap });
  assert.equal(blocks.length, 101);
  assert.equal(blocks.reduce((sum, b) => sum + b.count, 0), seedRoutines.length);

  for (const b of blocks) {
    const draftSlots = b.slots.map((s) => ({
      existingId: s.id,
      day: s.day,
      periodLabel: s.periodLabel,
      version: s.version,
      className: s.className,
      section: s.section,
      subject: s.subject,
      startTime: s.startTime,
      endTime: s.endTime,
      room: s.room,
    }));
    const plan = planTeacherRoutineChanges({
      teacherId: b.teacherId,
      originalSlots: b.slots,
      draftSlots,
      otherTeacherSlots: seedRoutines.filter((r) => r.teacherId === b.teacherId),
      teachers: seedTeachers,
    });
    assert.equal(plan.ok, true, `Block ${b.key} should plan cleanly, errors: ${plan.errors.join(' | ')}`);
    assert.equal(plan.creates.length, 0, `Block ${b.key} unexpected creates`);
    assert.equal(plan.updates.length, 0, `Block ${b.key} unexpected updates`);
    assert.equal(plan.deletes.length, 0, `Block ${b.key} unexpected deletes`);
  }
});

test('planTeacherRoutineChanges updates existing IDs in place, deletes cleared cells, creates only new non-empty cells', () => {
  const original = [
    mkSlot('sr_100', 't1', { day: 'Sunday', className: '8A' }),
    mkSlot('sr_101', 't1', { day: 'Sunday', className: '9B', periodLabel: 'Period 2', startTime: '09:50', endTime: '10:30' }),
  ];
  const draftSlots = [
    // sr_100 class changed -> update, keeps ID
    { existingId: 'sr_100', day: 'Sunday', periodLabel: 'Period 1', version: 'NDMSC', className: '10C', subject: 'Math', startTime: '09:00', endTime: '09:40' },
    // sr_101 omitted (cell cleared) -> delete
    // new Monday Period 1 -> create
    { existingId: null, day: 'Monday', periodLabel: 'Period 1', version: 'NDMSC', className: '7A', subject: 'Math', startTime: '09:00', endTime: '09:40' },
  ];
  const plan = planTeacherRoutineChanges({ teacherId: 't1', originalSlots: original, draftSlots, teachers });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.deletes, ['sr_101']);
  assert.equal(plan.updates.length, 1);
  assert.equal(plan.updates[0].id, 'sr_100');
  assert.equal(plan.updates[0].className, '10C');
  assert.equal(plan.updates[0].teacherName, 'Alice');
  assert.equal(plan.creates.length, 1);
  assert.equal(plan.creates[0].id, undefined, 'creates carry no ID so adapter assigns fresh r_* ID');
  assert.deepEqual(plan.stats, { createCount: 1, updateCount: 1, deleteCount: 1, unchangedCount: 0, totalAfter: 2 });
});

test('planTeacherRoutineChanges is atomic on out-of-scope IDs, cross-teacher IDs, duplicates and invalid values', () => {
  const original = [mkSlot('sr_1', 't1'), mkSlot('sr_2', 't1', { day: 'Monday' })];
  const baseRow = { day: 'Sunday', period: 1, version: 'NDMSC', className: '8A', subject: 'Math', startTime: '09:00', endTime: '09:40' };

  // Out-of-scope existingId (belongs to another block)
  let p = planTeacherRoutineChanges({
    teacherId: 't1',
    originalSlots: [original[0]],
    draftSlots: [{ ...baseRow, existingId: 'sr_2' }],
    teachers,
  });
  assert.equal(p.ok, false);
  assert.equal(p.creates.length + p.updates.length, 0);
  assert.deepEqual(p.deletes, []);
  assert.match(p.errors.join(' '), /outside the routine block/);

  // Cross-teacher originalSlots rejected
  p = planTeacherRoutineChanges({
    teacherId: 't1',
    originalSlots: [original[0], mkSlot('sr_b', 't2')],
    draftSlots: [],
    teachers,
  });
  assert.equal(p.ok, false);

  // Duplicate existingId rejected
  p = planTeacherRoutineChanges({
    teacherId: 't1',
    originalSlots: original,
    draftSlots: [{ ...baseRow, existingId: 'sr_1' }, { ...baseRow, existingId: 'sr_1', startTime: '09:00' }],
    teachers,
  });
  assert.equal(p.ok, false);

  // Invalid time range, missing subject, blank class
  p = planTeacherRoutineChanges({
    teacherId: 't1',
    originalSlots: original,
    draftSlots: [
      { ...baseRow, existingId: 'sr_1', startTime: '10:00', endTime: '09:00' },
      { ...baseRow, existingId: 'sr_2', subject: '' },
      { ...baseRow, className: '   ' },
    ],
    teachers,
  });
  assert.equal(p.ok, false);
  assert.equal(p.errors.length, 3);

  // Exact duplicate inside draft and duplicate of outside block slot
  const outside = [mkSlot('sr_out', 't1', { day: 'Tuesday', className: '6Z', startTime: '09:00', endTime: '09:40' })];
  p = planTeacherRoutineChanges({
    teacherId: 't1',
    originalSlots: original,
    draftSlots: [
      baseRow,
      { ...baseRow }, // exact duplicate of baseRow
      { ...baseRow, day: 'Tuesday', className: '6Z' }, // exact duplicate of outside slot
    ],
    otherTeacherSlots: outside,
    teachers,
  });
  assert.equal(p.ok, false);
  assert.match(p.errors.join(' '), /duplicates/);
  assert.match(p.errors.join(' '), /outside this block/);
});

test('planner warns (non-blocking) on overlapping times vs other blocks and reports assignment impact ignoring CANCELLED', () => {
  const original = [mkSlot('sr_1', 't1', { day: 'Sunday', className: '8A', startTime: '09:00', endTime: '09:40' })];
  const otherTeacherSlots = [
    mkSlot('sr_m', 't1', { day: 'Sunday', className: '7M', startTime: '09:20', endTime: '09:50', periodLabel: 'Period 1' }),
  ];
  const draftSlots = [
    { existingId: 'sr_1', day: 'Sunday', period: 1, version: 'NDMSC', className: '10A', subject: 'Math', startTime: '09:00', endTime: '09:40' },
  ];
  const assignments = [
    { id: 'a1', date: '2027-05-01', routineSlotId: 'sr_1', status: 'ASSIGNED' },
    { id: 'a2', date: '2027-01-01', routineSlotId: 'sr_1', status: 'APPROVED' },
    { id: 'a3', date: '2027-05-02', routineSlotId: 'sr_1', status: 'CANCELLED' }, // ignored
  ];
  const plan = planTeacherRoutineChanges({
    teacherId: 't1',
    originalSlots: original,
    draftSlots,
    otherTeacherSlots,
    teachers,
    assignments,
    referenceDate: '2027-01-15',
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.warnings.length, 1);
  assert.match(plan.warnings[0], /10A .* overlaps 7M/);
  assert.deepEqual(plan.impact, { removedAssignmentRefs: 0, updatedAssignmentRefs: 2, futureAssignmentRefs: 1 });
});

test('prepareTeacherRoutineWrite enforces teacher ownership, ID stability, and validation atomically', () => {
  const current = [
    mkSlot('sr_1', 't1', { className: '8A' }),
    mkSlot('sr_2', 't1', { day: 'Monday', className: '9A' }),
    mkSlot('sr_other', 't2', { className: '10A', subject: 'English' }),
  ];
  let counter = 0;
  const idFactory = () => `r_new_${++counter}`;

  // Mixed update + create + delete
  const res = prepareTeacherRoutineWrite({
    teacherId: 't1',
    upserts: [
      { id: 'sr_1', teacherId: 't1', day: 'Sunday', version: 'NDMSC', className: '8B', subject: 'Math', periodLabel: 'Period 1', startTime: '09:00', endTime: '09:40' },
      { id: null, teacherId: 't1', day: 'Tuesday', version: 'JIDSC', className: '6A', subject: 'Math', periodLabel: 'Period 2', startTime: '09:50', endTime: '10:30' },
    ],
    deleteIds: ['sr_2'],
    currentRoutines: current,
    teachers,
    idFactory,
  });
  assert.deepEqual(res.deleteIds, ['sr_2']);
  assert.deepEqual(res.updateIds, ['sr_1']);
  assert.deepEqual(res.newIds, ['r_new_1']);
  assert.equal(res.upserts.length, 2);
  assert.equal(res.upserts[0].id, 'sr_1');
  assert.equal(res.upserts[0].className, '8B');
  assert.equal(res.upserts[1].id, 'r_new_1');
  assert.equal(res.upserts[1].teacherName, 'Alice');

  // Cross-teacher update blocked
  assert.throws(() => prepareTeacherRoutineWrite({
    teacherId: 't1',
    upserts: [{ id: 'sr_other', teacherId: 't1', day: 'Sunday', version: 'NDMSC', className: '8A', subject: 'Math', startTime: '09:00', endTime: '09:40' }],
    currentRoutines: current,
    teachers,
    idFactory,
  }), /belongs to a different teacher/);

  // Cross-teacher delete blocked
  assert.throws(() => prepareTeacherRoutineWrite({
    teacherId: 't1',
    deleteIds: ['sr_other'],
    currentRoutines: current,
    teachers,
    idFactory,
  }), /belongs to a different teacher/);

  // Spoofed payload teacherId different from batch teacherId blocked
  assert.throws(() => prepareTeacherRoutineWrite({
    teacherId: 't1',
    upserts: [{ teacherId: 't2', day: 'Sunday', version: 'NDMSC', className: '8A', subject: 'Math', startTime: '09:00', endTime: '09:40' }],
    currentRoutines: current,
    teachers,
    idFactory,
  }), /must belong to the selected teacher/);

  // Same ID in update and delete blocked
  assert.throws(() => prepareTeacherRoutineWrite({
    teacherId: 't1',
    upserts: [{ id: 'sr_1', teacherId: 't1', day: 'Sunday', version: 'NDMSC', className: '8A', subject: 'Math', startTime: '09:00', endTime: '09:40' }],
    deleteIds: ['sr_1'],
    currentRoutines: current,
    teachers,
    idFactory,
  }), /both updated and deleted/);
});

test('routine edits never change saved proxy totals (proxyTotal/proxyToday invariants)', () => {
  const beforeAssignments = [
    { id: 'a1', date: '2027-03-01', routineSlotId: 'sr_1', absentTeacherId: 't1', proxyTeacherId: 't2', className: '8A', status: 'ASSIGNED', startTime: '09:00', endTime: '09:40' },
    { id: 'a2', date: '2027-03-02', routineSlotId: 'sr_2', absentTeacherId: 't1', proxyTeacherId: 't2', className: '9A', status: 'CANCELLED', startTime: '09:50', endTime: '10:30' },
  ];
  const beforeStats = computeTeacherStats({ teachers, routines: seedRoutines, assignments: beforeAssignments, date: '2027-03-01' });

  // Simulate editing/clearing every slot on Sunday (routine changed completely)
  const editedRoutines = seedRoutines.filter((r) => !(r.teacherId === 't1' && r.day === 'Sunday'));
  const afterStats = computeTeacherStats({ teachers, routines: editedRoutines, assignments: beforeAssignments, date: '2027-03-01' });
  for (const t of teachers) {
    const b = beforeStats.find((x) => x.id === t.id);
    const a = afterStats.find((x) => x.id === t.id);
    assert.equal(a.proxyToday, b.proxyToday);
    assert.equal(a.proxyTotal, b.proxyTotal);
  }
});
