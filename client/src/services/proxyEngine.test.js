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
