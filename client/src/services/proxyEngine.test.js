import test from 'node:test';
import assert from 'node:assert/strict';
import { generateProxyPlan } from './proxyEngine.js';
import { validateCandidate, assertValidManualAssignment, buildTeacherDayLoad } from './validation.js';
import { intervalsOverlap } from '../utils/time.js';

const DAY = 'Sunday';
const DATE = '2026-04-12';

const mkTeacher = (id, name, subjects = [], extra = {}) => ({ id, name, subjects, active: true, ...extra });
const mkSlot = (id, teacherId, start, end, subject, extra = {}) => ({
  id,
  teacherId,
  teacherName: extra.teacherName || teacherId,
  day: DAY,
  version: extra.version || 'JIDSC',
  className: extra.className || `Class-${id}`,
  subject,
  periodLabel: extra.periodLabel || 'P1',
  startTime: start,
  endTime: end,
  ...extra,
});

const run = (teachers, routines, absentTeacherIds, existingAssignments = [], maxDailyClasses = 5) =>
  generateProxyPlan({ date: DATE, day: DAY, teachers, routines, absentTeacherIds, existingAssignments, maxDailyClasses });

test('intervalsOverlap uses actual times; touching endpoints do not overlap', () => {
  assert.equal(intervalsOverlap('09:00', '09:45', '09:45', '10:30'), false);
  assert.equal(intervalsOverlap('09:00', '09:45', '09:30', '10:15'), true);
  assert.equal(intervalsOverlap('09:00', '09:45', '10:00', '10:45'), false);
});

test('absent teacher is never assigned as proxy', () => {
  const teachers = [
    mkTeacher('t1', 'Absent One', ['Math']),
    mkTeacher('t2', 'Absent Two', ['Math']),
    mkTeacher('t3', 'Present One', ['Math']),
  ];
  const routines = [
    mkSlot('s1', 't1', '09:00', '09:45', 'Math', { className: '7A' }),
    mkSlot('s2', 't2', '10:00', '10:45', 'Math', { className: '7B' }),
  ];
  const { assignments } = run(teachers, routines, ['t1', 't2']);
  assert.equal(assignments.length, 2);
  for (const a of assignments) {
    assert.notEqual(a.proxyTeacherId, 't1');
    assert.notEqual(a.proxyTeacherId, 't2');
    assert.equal(a.proxyTeacherId, 't3');
  }
});

test('daily limit: 4+1 allowed, 4+2 blocked, 5+1 blocked (max 5)', () => {
  const teachers = [mkTeacher('absent', 'Absent', ['Math']), mkTeacher('a', 'Teacher A', ['Math'])];
  const routines = [
    mkSlot('a1', 'a', '08:00', '08:45', 'Math', { className: 'A1' }),
    mkSlot('a2', 'a', '09:00', '09:45', 'Math', { className: 'A2' }),
    mkSlot('a3', 'a', '10:00', '10:45', 'Math', { className: 'A3' }),
    mkSlot('a4', 'a', '11:00', '11:45', 'Math', { className: 'A4' }),
    mkSlot('x1', 'absent', '12:00', '12:45', 'Math', { className: 'X1' }),
    mkSlot('x2', 'absent', '13:00', '13:45', 'Math', { className: 'X2' }),
  ];
  const { assignments } = run(teachers, routines, ['absent']);
  assert.equal(assignments.filter((a) => a.status === 'ASSIGNED').length, 1);
  assert.equal(assignments.filter((a) => a.status === 'UNASSIGNED').length, 1);

  const teachers2 = [mkTeacher('absent', 'Absent', ['Math']), mkTeacher('b', 'Teacher B', ['Math'])];
  const routines2 = [
    mkSlot('b1', 'b', '08:00', '08:45', 'Math', { className: 'B1' }),
    mkSlot('b2', 'b', '09:00', '09:45', 'Math', { className: 'B2' }),
    mkSlot('b3', 'b', '10:00', '10:45', 'Math', { className: 'B3' }),
    mkSlot('b4', 'b', '11:00', '11:45', 'Math', { className: 'B4' }),
    mkSlot('b5', 'b', '12:00', '12:45', 'Math', { className: 'B5' }),
    mkSlot('x1', 'absent', '13:00', '13:45', 'Math', { className: 'X1' }),
  ];
  const res2 = run(teachers2, routines2, ['absent']);
  assert.equal(res2.assignments[0].status, 'UNASSIGNED');
});

test('overlapping actual intervals block even with different period numbers', () => {
  const teachers = [mkTeacher('absent', 'Absent', ['Science']), mkTeacher('c', 'Teacher C', ['Science'])];
  const routines = [
    mkSlot('c1', 'c', '09:00', '09:50', 'Science', { periodLabel: 'Period 1', version: 'NDMSC', className: '8A' }),
    mkSlot('x1', 'absent', '09:30', '10:15', 'Science', { periodLabel: 'Period 2', version: 'JIDSC', className: '8B' }),
  ];
  assert.equal(run(teachers, routines, ['absent']).assignments[0].status, 'UNASSIGNED');
});

test('same period label but non-overlapping times is allowed', () => {
  const teachers = [mkTeacher('absent', 'Absent', ['Science']), mkTeacher('c', 'Teacher C', ['Science'])];
  const routines = [
    mkSlot('c1', 'c', '08:00', '08:45', 'Science', { periodLabel: 'Period 1', version: 'NDMSC', className: '8A' }),
    mkSlot('x1', 'absent', '09:00', '09:45', 'Science', { periodLabel: 'Period 1', version: 'JIDSC', className: '8B' }),
  ];
  const a = run(teachers, routines, ['absent']).assignments[0];
  assert.equal(a.status, 'ASSIGNED');
  assert.equal(a.proxyTeacherId, 'c');
});

test('subject match then lower workload then deterministic tie-break', () => {
  const teachers = [
    mkTeacher('absent', 'Absent', ['Math']),
    mkTeacher('t-low', 'Zed', ['Math']),
    mkTeacher('t-high', 'Amy', ['Math']),
    mkTeacher('t-other', 'Ben', ['English']),
  ];
  const routines = [
    mkSlot('h1', 't-high', '08:00', '08:45', 'Math', { className: 'H1' }),
    mkSlot('h2', 't-high', '10:00', '10:45', 'Math', { className: 'H2' }),
    mkSlot('l1', 't-low', '08:00', '08:45', 'Math', { className: 'L1' }),
    mkSlot('x1', 'absent', '12:00', '12:45', 'Math', { className: 'X1' }),
  ];
  assert.equal(run(teachers, routines, ['absent']).assignments[0].proxyTeacherId, 't-low');

  const teachers2 = [
    mkTeacher('absent', 'Absent', ['Math']),
    mkTeacher('t-z', 'Zed', ['Math']),
    mkTeacher('t-a', 'Amy', ['Math']),
  ];
  const routines2 = [mkSlot('x1', 'absent', '12:00', '12:45', 'Math', { className: 'X1' })];
  assert.equal(run(teachers2, routines2, ['absent']).assignments[0].proxyTeacherId, 't-a');
});

test('multiple simultaneous absences update load after every assignment', () => {
  const teachers = [
    mkTeacher('abs1', 'Absent 1', ['Math']),
    mkTeacher('abs2', 'Absent 2', ['Math']),
    mkTeacher('p1', 'Proxy 1', ['Math']),
    mkTeacher('p2', 'Proxy 2', ['Math']),
  ];
  const routines = [];
  for (const id of ['p1', 'p2']) {
    ['07:00', '08:00', '09:00', '10:00'].forEach((s, i) => {
      const [h, m] = s.split(':');
      const end = `${String(Number(h)).padStart(2, '0')}:${String(Number(m) + 45).padStart(2, '0')}`;
      routines.push(mkSlot(`${id}${i}`, id, s, end, 'Math', { className: `${id}${i}` }));
    });
  }
  routines.push(mkSlot('x1', 'abs1', '11:00', '11:45', 'Math', { className: 'X1' }));
  routines.push(mkSlot('x2', 'abs2', '12:00', '12:45', 'Math', { className: 'X2' }));

  const { assignments } = run(teachers, routines, ['abs1', 'abs2']);
  assert.equal(assignments.length, 2);
  assert.ok(assignments.every((a) => a.status === 'ASSIGNED'));
  assert.deepEqual(assignments.map((a) => a.proxyTeacherId).sort(), ['p1', 'p2']);
});

test('no eligible candidate -> UNASSIGNED', () => {
  const teachers = [
    mkTeacher('absent', 'Absent', ['Physics']),
    mkTeacher('p1', 'Proxy 1', ['Physics'], { active: false }),
  ];
  const routines = [mkSlot('x1', 'absent', '09:00', '09:45', 'Physics', { className: 'X1' })];
  const a = run(teachers, routines, ['absent']).assignments[0];
  assert.equal(a.status, 'UNASSIGNED');
  assert.equal(a.proxyTeacherId, null);
});

test('invalid manual overrides are rejected by shared validation', () => {
  const teachers = [mkTeacher('absent', 'Absent', ['Math']), mkTeacher('p1', 'Proxy 1', ['Math'])];
  const slot = mkSlot('x1', 'absent', '09:00', '09:45', 'Math', { className: 'X1' });
  const loadMap = buildTeacherDayLoad({ date: DATE, routines: [slot], assignments: [] });

  assert.throws(() => assertValidManualAssignment({
    candidate: teachers[0], slot, date: DATE, absentTeacherIds: new Set(['absent']), loadMap, maxDailyClasses: 5,
  }), /Invalid assignment/);

  const loadMap2 = buildTeacherDayLoad({
    date: DATE,
    routines: [slot, mkSlot('p1c', 'p1', '09:15', '10:00', 'English', { className: 'C1' })],
    assignments: [],
  });
  const conflict = validateCandidate({
    candidate: teachers[1], slot, date: DATE, absentTeacherIds: new Set(['absent']), loadMap: loadMap2, maxDailyClasses: 5,
  });
  assert.equal(conflict.ok, false);
  assert.ok(conflict.reasons.some((r) => r.toLowerCase().includes('time conflict')));

  const loadMap3 = buildTeacherDayLoad({
    date: DATE,
    routines: [
      slot,
      mkSlot('p2a', 'p1', '07:00', '07:45', 'Math', { className: 'A' }),
      mkSlot('p2b', 'p1', '08:00', '08:45', 'Math', { className: 'B' }),
      mkSlot('p2c', 'p1', '10:00', '10:45', 'Math', { className: 'C' }),
      mkSlot('p2d', 'p1', '11:00', '11:45', 'Math', { className: 'D' }),
      mkSlot('p2e', 'p1', '12:00', '12:45', 'Math', { className: 'E' }),
    ],
    assignments: [],
  });
  const over = validateCandidate({
    candidate: teachers[1], slot, date: DATE, absentTeacherIds: new Set(['absent']), loadMap: loadMap3, maxDailyClasses: 5,
  });
  assert.equal(over.ok, false);
  assert.ok(over.reasons.some((r) => r.toLowerCase().includes('limit')));
});

/** ---------------------------------------------------------
 * New: Class-level dedupe rules
 * --------------------------------------------------------- */

test('same class of an absent teacher gets only ONE proxy assignment', () => {
  // Two slots for the same class/date; only one proxy should be generated
  const teachers = [
    mkTeacher('t1', 'Teacher One', ['Math']),
    mkTeacher('t2', 'Teacher Two', ['Math']),
    mkTeacher('t3', 'Teacher Three', ['Math']),
  ];
  const routines = [
    mkSlot('s1', 't1', '09:00', '09:45', 'Math', { className: '8A', section: 'A' }),
    mkSlot('s2', 't2', '10:00', '10:45', 'Math', { className: '8A', section: 'A' }),
    mkSlot('x1', 't1', '12:00', '12:45', 'Math', { className: '8A', section: 'A' }),
  ];
  // Both s1 and s2 have the same absent teacher t1, same class 8A — should only generate 1 proxy
  const { assignments, summary } = run(teachers, routines, ['t1']);
  const assigned = assignments.filter((a) => a.status === 'ASSIGNED');
  // At most one proxy for 8A|A on this date
  const proxyFor8a = assigned.filter((a) => a.className === '8A' && a.section === 'A');
  assert.equal(proxyFor8a.length, 1, 'Only one proxy per class/date, even with two routine slots');
  assert.equal(summary.skippedDuplicateClassCount, 1, 'One duplicate class slot was skipped');

  // The kept proxy should use the earliest slot
  assert.equal(proxyFor8a[0].routineSlotId, 's1', 'The kept proxy should use the earliest slot');
});

test('same class on same date with different sections still generates separate proxies', () => {
  // Two slots for same class name but different sections should both get proxies
  const teachers = [
    mkTeacher('t1', 'Teacher One', ['Math']),
    mkTeacher('t2', 'Teacher Two', ['Math']),
    mkTeacher('t3', 'Teacher Three', ['Math']),
  ];
  const routines = [
    mkSlot('s1', 't1', '09:00', '09:45', 'Math', { className: '8A', section: 'A' }),
    mkSlot('s2', 't2', '10:00', '10:45', 'Math', { className: '8A', section: 'B' }),
    mkSlot('x1', 'absent', '12:00', '12:45', 'Math', { className: '8A', section: 'A' }),
    mkSlot('x2', 'absent', '13:00', '13:45', 'Math', { className: '8A', section: 'B' }),
  ];
  const { assignments } = run(teachers, routines, ['absent']);
  const assigned = assignments.filter((a) => a.status === 'ASSIGNED');
  // Two sections A and B should each get one proxy (4 total slots → 2 kept)
  const sections = new Set(assigned.map((a) => a.section));
  assert.equal(sections.size, 2, 'Sections A and B each get a proxy');
  assert.ok(sections.has('A') && sections.has('B'));
});

test('existing saved assignment blocks duplicate class proxy on save', () => {
  // Simulate that an assignment for 8A|A already exists from a previous date
  const teachers = [
    mkTeacher('t1', 'Teacher One', ['Math']),
    mkTeacher('t2', 'Teacher Two', ['Math']),
    mkTeacher('t3', 'Teacher Three', ['Math']),
  ];
  const routines = [
    mkSlot('s1', 't1', '09:00', '09:45', 'Math', { className: '8A', section: 'A' }),
    mkSlot('s2', 't2', '10:00', '10:45', 'Math', { className: '8A', section: 'A' }),
    mkSlot('x1', 't1', '12:00', '12:45', 'Math', { className: '8A', section: 'A' }),
  ];
  // The engine checks classAssignmentKey; having an already-saved assignment for 8A|A
  // should cause the second slot to be treated as duplicate and skipped.
  const existing = [
    {
      id: 'as_001',
      date: DATE,
      routineSlotId: 's1',
      absentTeacherId: 't1',
      absentTeacherName: 'Teacher One',
      className: '8A',
      section: 'A',
      subject: 'Math',
      proxyTeacherId: 't3',
      proxyTeacherName: 'Teacher Three',
      status: 'ASSIGNED',
      note: '',
      startTime: '09:00',
      endTime: '09:45',
      version: 'JIDSC',
    }
  ];
  // The rule should reject the duplicate on save
  const res = run(teachers, routines, ['t1'], existing);
  const proxyFor8a = res.assignments.filter((a) => a.className === '8A' && a.section === 'A');
  // Should not generate another proxy for the already-covered class
  assert.equal(proxyFor8a.length, 0, 'Do not generate duplicate proxy for already-covered class/date');
});

test('same class across JIDSC and NDMSC still gets only ONE proxy', () => {
  const teachers = [
    mkTeacher('t1', 'Teacher One', ['ICT']),
    mkTeacher('t2', 'Teacher Two', ['ICT']),
    mkTeacher('t3', 'Teacher Three', ['ICT']),
  ];
  const routines = [
    mkSlot('s1', 't1', '09:00', '09:45', 'ICT', { className: '6C', section: 'A', version: 'JIDSC' }),
    mkSlot('s2', 't1', '11:15', '12:00', 'ICT', { className: '6C', section: 'A', version: 'NDMSC' }),
  ];
  const { assignments, summary } = run(teachers, routines, ['t1']);
  assert.equal(assignments.length, 1, 'Only one proxy for class 6C on this date');
  assert.equal(summary.skippedDuplicateClassCount, 1);
});

test('assignments are grouped by absent teacher', () => {
  const teachers = [
    mkTeacher('abs1', 'A Teacher', ['Math']),
    mkTeacher('abs2', 'B Teacher', ['Math']),
    mkTeacher('p1', 'Proxy 1', ['Math']),
    mkTeacher('p2', 'Proxy 2', ['Math']),
  ];
  const routines = [
    mkSlot('a1', 'abs1', '09:00', '09:45', 'Math', { className: '1A' }),
    mkSlot('a2', 'abs1', '11:00', '11:45', 'Math', { className: '1B' }),
    mkSlot('b1', 'abs2', '10:00', '10:45', 'Math', { className: '2A' }),
    mkSlot('b2', 'abs2', '12:00', '12:45', 'Math', { className: '2B' }),
  ];
  const names = run(teachers, routines, ['abs1', 'abs2']).assignments.map((a) => a.absentTeacherName);
  assert.deepEqual(names, ['A Teacher', 'A Teacher', 'B Teacher', 'B Teacher']);
});

test('different class/section combos each get their own proxy even with overlapping times', () => {
  // Even if slots overlap in time, different class/section should each get a proxy
  const teachers = [
    mkTeacher('t1', 'Teacher One', ['Math']),
    mkTeacher('t2', 'Teacher Two', ['Math']),
    mkTeacher('t3', 'Teacher Three', ['Math']),
  ];
  const routines = [
    mkSlot('s1', 't1', '09:00', '10:00', 'Math', { className: '9A', section: 'A' }),
    mkSlot('s2', 't2', '09:30', '10:30', 'Math', { className: '9A', section: 'B' }),
    mkSlot('x1', 'absent', '11:00', '12:00', 'Math', { className: '9A', section: 'A' }),
    mkSlot('x2', 'absent', '11:30', '12:30', 'Math', { className: '9A', section: 'B' }),
  ];
  const { assignments } = run(teachers, routines, ['absent']);
  const assigned = assignments.filter((a) => a.status === 'ASSIGNED');
  // Sections A and B each get one proxy — 4 slots, 2 sections → 2 kept
  const proxySections = new Set(assigned.map((a) => a.section));
  assert.equal(proxySections.size, 2, 'Different sections each get one proxy');
  assert.ok(proxySections.has('A') && proxySections.has('B'));
});
