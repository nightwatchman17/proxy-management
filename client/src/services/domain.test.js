import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEED_VERSION,
  dayNameFromDate,
  normalizeDay,
  validateRoutine,
  assertUniqueEmpId,
  computeTeacherStats,
  pickProxyCandidate,
  planSaveAssignments,
  preserveHistoryAcrossSeed,
  recommendProxyForRow,
  buildDailyDashboard,
  normalizeAbsenceType,
  computeSummaryStats,
  computePeriodSummary,
} from './domain.js';
import { buildTeacherDayLoad } from './validation.js';
import {
  isValidDateString, shiftDate, ytdRange, monthRange, sortByDir,
} from '../utils/format.js';

const DATE = '2026-04-12'; // Sunday

const mkTeacher = (id, name, subjects = [], extra = {}) => ({
  id, empId: '', name, subjects, active: true, maxDailyClasses: null, ...extra,
});
const mkSlot = (id, teacherId, start, end, extra = {}) => ({
  id, teacherId, teacherName: teacherId, day: 'Sunday', version: 'NDMSC',
  className: extra.className || `Class-${id}`, section: '', subject: extra.subject || 'Math',
  periodLabel: extra.periodLabel || 'Period 1', startTime: start, endTime: end, room: '', ...extra,
});

test('SEED_VERSION is 2 and date/day helpers work', () => {
  assert.equal(SEED_VERSION, 2);
  assert.equal(dayNameFromDate('2026-04-12'), 'Sunday');
  assert.equal(dayNameFromDate('2026-04-13'), 'Monday');
  assert.equal(dayNameFromDate('2026-04-17'), 'Friday');
  assert.equal(normalizeDay('sun'), 'Sunday');
  assert.equal(normalizeDay('Thursday'), 'Thursday');
});

test('validateRoutine enforces HH:MM and start < end by minutes', () => {
  const base = { teacherId: 't1', day: 'Sunday', version: 'NDMSC', className: '9A', subject: 'Math', startTime: '09:00', endTime: '09:40' };
  assert.equal(validateRoutine(base), true);
  assert.throws(() => validateRoutine({ ...base, startTime: '10:00', endTime: '09:00' }), /startTime must be before endTime/);
  assert.throws(() => validateRoutine({ ...base, startTime: '09:00', endTime: '09:00' }), /startTime must be before endTime/);
  assert.throws(() => validateRoutine({ ...base, startTime: '25:00' }), /HH:MM/);
  assert.throws(() => validateRoutine({ ...base, startTime: '9:5' }), /HH:MM/);
});

test('assertUniqueEmpId rejects duplicate non-empty Emp IDs only', () => {
  const teachers = [mkTeacher('emp_1', 'A', [], { empId: '10004' }), mkTeacher('emp_2', 'B', [], { empId: '10005' })];
  assert.throws(() => assertUniqueEmpId(teachers, '10004'), /Emp ID 10004 already belongs to A/);
  assert.doesNotThrow(() => assertUniqueEmpId(teachers, '10004', 'emp_1'));
  assert.doesNotThrow(() => assertUniqueEmpId(teachers, ''));
});

test('computeTeacherStats counts ASSIGNED and APPROVED once, ignores CANCELLED, separates dates and teachers', () => {
  const teachers = [mkTeacher('t1', 'One'), mkTeacher('t2', 'Two')];
  const routines = [
    mkSlot('r1', 't1', '09:00', '09:40'),
    mkSlot('r2', 't1', '10:00', '10:40'),
    { ...mkSlot('r3', 't1', '11:00', '11:40'), day: 'Monday' },
  ];
  const assignments = [
    { id: 'a1', date: DATE, proxyTeacherId: 't1', status: 'ASSIGNED' },
    { id: 'a2', date: DATE, proxyTeacherId: 't1', status: 'APPROVED' },
    { id: 'a3', date: DATE, proxyTeacherId: 't1', status: 'CANCELLED' },
    { id: 'a4', date: '2026-04-13', proxyTeacherId: 't1', status: 'ASSIGNED' },
    { id: 'a5', date: DATE, proxyTeacherId: 't2', status: 'ASSIGNED' },
    { id: 'a6', date: DATE, proxyTeacherId: null, status: 'UNASSIGNED' },
  ];
  const absences = [{ date: DATE, teacherId: 't2' }];
  const stats = computeTeacherStats({ teachers, routines, assignments, absences, date: DATE, maxDailyClasses: 5 });
  const s1 = stats.find((s) => s.id === 't1');
  const s2 = stats.find((s) => s.id === 't2');
  assert.equal(s1.proxyTotal, 3); // a1, a2, a4 (a3 cancelled)
  assert.equal(s1.proxyToday, 2); // a1, a2
  assert.equal(s1.regularToday, 2);
  assert.equal(s1.weeklyRegular, 3);
  assert.equal(s1.totalToday, 4);
  assert.equal(s1.absentToday, false);
  assert.equal(s2.proxyToday, 1);
  assert.equal(s2.absentToday, true);

  // Approve/cancel transitions do not double count:
  const afterApprove = computeTeacherStats({
    teachers, routines, absences, date: DATE, maxDailyClasses: 5,
    assignments: assignments.map((a) => a.id === 'a1' ? { ...a, status: 'APPROVED' } : a),
  });
  assert.equal(afterApprove.find((s) => s.id === 't1').proxyToday, 2);
});

test('pickProxyCandidate ignores self when ignoreAssignmentId is passed (regenerate has no self conflict)', () => {
  const teachers = [
    mkTeacher('absent', 'Absent', ['Math']),
    mkTeacher('busy', 'Busy', ['Math']), // at limit when its own existing proxy is ignored? no: busy has regular
    mkTeacher('current', 'Current', ['Math']),
  ];
  const slot = mkSlot('s1', 'absent', '09:00', '09:40', { subject: 'Math', className: '7A' });
  const routines = [mkSlot('reg-busy', 'busy', '09:00', '09:40', { className: '9Z' })];
  const existingProxy = {
    id: 'as_1', date: DATE, routineSlotId: 's1', proxyTeacherId: 'current',
    startTime: '09:00', endTime: '09:40', status: 'ASSIGNED', className: '7A',
  };
  const loadMap = buildTeacherDayLoad({ date: DATE, routines, assignments: [existingProxy] });
  const absentSet = new Set(['absent']);

  // Without ignoreAssignmentId: 'current' conflicts with its own proxy AND 'busy' conflicts with regular.
  assert.equal(pickProxyCandidate({ slot, date: DATE, teachers, absentTeacherIds: absentSet, loadMap, maxDailyClasses: 5 }), null);

  // With ignoreAssignmentId: 'current' can keep/receive the slot again (no self time conflict).
  const picked = pickProxyCandidate({
    slot, date: DATE, teachers, absentTeacherIds: absentSet, loadMap, maxDailyClasses: 5, ignoreAssignmentId: 'as_1',
  });
  assert.equal(picked?.id, 'current');

  // respect ignoreAssignmentId for daily load limit too:
  const teachersTight = [
    mkTeacher('absent', 'Absent', ['Math']),
    mkTeacher('full', 'Full', ['Math'], { maxDailyClasses: 1 }),
  ];
  const loadTight = buildTeacherDayLoad({
    date: DATE,
    routines: [],
    assignments: [{ ...existingProxy, proxyTeacherId: 'full' }],
  });
  assert.equal(pickProxyCandidate({
    slot, date: DATE, teachers: teachersTight, absentTeacherIds: absentSet, loadMap: loadTight, maxDailyClasses: 5,
  }), null);
  assert.equal(pickProxyCandidate({
    slot, date: DATE, teachers: teachersTight, absentTeacherIds: absentSet, loadMap: loadTight, maxDailyClasses: 5, ignoreAssignmentId: 'as_1',
  })?.id, 'full');
});

test('recommendProxyForRow accounts for other staged rows proxies and absences', () => {
  const teachers = [
    mkTeacher('abs1', 'Absent1', ['Math']),
    mkTeacher('p1', 'Alpha', ['Math']),
    mkTeacher('p2', 'Beta', ['Math']),
  ];
  const slotA = mkSlot('sA', 'abs1', '09:00', '09:40', { className: '7A' });
  const staged = [
    { id: 'plan_1', routineSlotId: 'sA', proxyTeacherId: 'p1', startTime: '09:00', endTime: '09:40', className: '7A', status: 'ASSIGNED' },
  ];
  // Excluding plan_1 itself -> p1 is chosen
  const chosenSelf = recommendProxyForRow({
    date: DATE, slot: slotA, teachers, routines: [], absences: [], stagedRows: staged, currentStagedId: 'plan_1',
  });
  assert.equal(chosenSelf?.id, 'p1');

  // Overlapping different slot in staged taken by p1 -> picks p2
  const slotB = mkSlot('sB', 'abs1', '09:10', '09:50', { className: '8B' });
  const chosenOther = recommendProxyForRow({
    date: DATE, slot: slotB, teachers, routines: [], absences: [], stagedRows: staged, currentStagedId: 'plan_2',
  });
  assert.equal(chosenOther?.id, 'p2');
});

test('planSaveAssignments: one-proxy-per-class across versions, drops CANCELLED, atomic errors, no plan_ ids', () => {
  const teachers = [mkTeacher('abs1', 'Absent1'), mkTeacher('p1', 'P1', ['Math']), mkTeacher('p2', 'P2', ['Math'])];
  const routines = [
    mkSlot('s1', 'abs1', '09:00', '09:40', { className: '7A', version: 'NDMSC' }),
    mkSlot('s2', 'abs1', '10:00', '10:40', { className: '7A', version: 'JIDSC' }), // same class, later time, different version
    mkSlot('s3', 'abs1', '11:00', '11:40', { className: '8B' }),
  ];
  const items = [
    { id: 'plan_1', routineSlotId: 's1', proxyTeacherId: 'p1', status: 'ASSIGNED' },
    { id: 'plan_2', routineSlotId: 's2', proxyTeacherId: 'p2', status: 'ASSIGNED' }, // duplicate class 7A on date
    { id: 'plan_3', routineSlotId: 's3', proxyTeacherId: 'p2', status: 'CANCELLED' }, // dropped
  ];
  const res = planSaveAssignments({
    date: DATE, items, teachers, routines, absences: [{ date: DATE, teacherId: 'abs1' }], assignments: [],
  });
  assert.equal(res.toCreate.length, 0, 'atomic: nothing returned when errors exist');
  assert.equal(res.errors.length, 1);
  assert.match(res.errors[0].error, /already has a proxy on this date/i);
  assert.match(JSON.stringify(res.errors), /7A/); // human-readable class, not just hashes

  // Same batch overlapping time conflict for p1 on different classes:
  const overlapRoutines = [
    mkSlot('o1', 'abs1', '09:00', '09:40', { className: '7A' }),
    mkSlot('o2', 'abs1', '09:20', '10:00', { className: '9A' }),
  ];
  const overlap = planSaveAssignments({
    date: DATE,
    items: [
      { routineSlotId: 'o1', proxyTeacherId: 'p1', status: 'ASSIGNED' },
      { routineSlotId: 'o2', proxyTeacherId: 'p1', status: 'ASSIGNED' },
    ],
    teachers, routines: overlapRoutines, absences: [{ date: DATE, teacherId: 'abs1' }], assignments: [],
  });
  assert.equal(overlap.toCreate.length, 0);
  assert.equal(overlap.errors.length, 1);
  assert.match(overlap.errors[0].reasons.join(' '), /Time conflict/);

  // Valid save: clean fields, no plan_ id, status defaults, non-cancelled only.
  const ok = planSaveAssignments({
    date: DATE,
    items: [
      { id: 'plan_99', routineSlotId: 's1', proxyTeacherId: 'p1', status: 'APPROVED', _meta: { junk: 1 } },
      { id: 'plan_100', routineSlotId: 's3', proxyTeacherId: null, status: 'UNASSIGNED' },
      { id: 'plan_101', routineSlotId: 's2', proxyTeacherId: 'p2', status: 'CANCELLED' },
    ],
    teachers, routines, absences: [{ date: DATE, teacherId: 'abs1' }], assignments: [],
  });
  assert.equal(ok.errors.length, 0);
  assert.equal(ok.toCreate.length, 2);
  for (const row of ok.toCreate) {
    assert.equal('id' in row, false);
    assert.notEqual(row.status, 'CANCELLED');
    assert.ok(row.absentTeacherName);
  }
  assert.equal(ok.toCreate[0].status, 'APPROVED');
  assert.equal(ok.toCreate[1].status, 'UNASSIGNED');

  // Existing active assignment on class/date blocks new batch row regardless of version/slot:
  const blocked = planSaveAssignments({
    date: DATE,
    items: [{ routineSlotId: 's2', proxyTeacherId: 'p1' }],
    teachers, routines,
    absences: [{ date: DATE, teacherId: 'abs1' }],
    assignments: [{ id: 'as_1', date: DATE, routineSlotId: 's1', className: '7A', section: '', status: 'ASSIGNED', proxyTeacherId: 'p1' }],
  });
  assert.equal(blocked.toCreate.length, 0);
  assert.equal(blocked.errors.length, 1);
});

test('buildDailyDashboard aligns workload counts with computeTeacherStats', () => {
  const teachers = [mkTeacher('t1', 'One', ['Math'], { empId: '10001' })];
  const assignments = [
    { id: '1', date: DATE, proxyTeacherId: 't1', status: 'ASSIGNED' },
    { id: '2', date: DATE, proxyTeacherId: 't1', status: 'CANCELLED' },
  ];
  const dash = buildDailyDashboard({ teachers, routines: [], assignments, absences: [], date: DATE });
  assert.equal(dash.assignments, 1);
  assert.equal(dash.totalAssignments, 2);
  assert.equal(dash.byStatus.ASSIGNED, 1);
  assert.equal(dash.workloads[0].proxy, 1);
  assert.equal(dash.workloads[0].proxyTotal, 1);
  assert.equal(dash.day, 'Sunday');
});

test('preserveHistoryAcrossSeed remaps legacy IDs and preserves non-seed-referenced history safely', () => {
  const seedTeachers = [mkTeacher('emp_10009', 'Abdur Rahim', [], { empId: '10009' }), mkTeacher('extra_masfiha_mehjabin', 'Masfiha Mehjabin')];
  const oldTeachers = [
    mkTeacher('extra_abrahim', 'Ab. Rahim'),
    mkTeacher('extra_sazedul', 'Sazedul'),
    mkTeacher('emp_10009', 'Abdur Rahim', [], { empId: '10009' }),
  ];
  const absences = [
    { id: 'ab1', date: DATE, teacherId: 'extra_abrahim' },
    { id: 'ab2', date: DATE, teacherId: 'emp_10009' }, // duplicate after remap -> deduped
  ];
  const assignments = [
    { id: 'as1', date: DATE, absentTeacherId: 'emp_10009', proxyTeacherId: 'extra_sazedul', status: 'ASSIGNED' },
  ];
  const out = preserveHistoryAcrossSeed({ absences, assignments, oldTeachers, seedTeachers });
  assert.equal(out.absences.length, 1);
  assert.equal(out.absences[0].teacherId, 'emp_10009');
  assert.equal(out.assignments[0].proxyTeacherId, 'extra_sazedul');
  assert.equal(out.extraStubs.length, 1);
  assert.equal(out.extraStubs[0].id, 'extra_sazedul');
  assert.equal(out.extraStubs[0].active, false);
});

test('normalizeAbsenceType maps known variants and defaults to Absent', () => {
  assert.equal(normalizeAbsenceType(undefined), 'Absent');
  assert.equal(normalizeAbsenceType(''), 'Absent');
  assert.equal(normalizeAbsenceType('Absent'), 'Absent');
  assert.equal(normalizeAbsenceType('Early Leave'), 'Early Leave');
  assert.equal(normalizeAbsenceType('early-leave'), 'Early Leave');
  assert.equal(normalizeAbsenceType('EL'), 'Early Leave');
  assert.equal(normalizeAbsenceType('Late Coming'), 'Late Coming');
  assert.equal(normalizeAbsenceType('late coming'), 'Late Coming');
  assert.equal(normalizeAbsenceType('LC'), 'Late Coming');
  assert.equal(normalizeAbsenceType('something else'), 'Absent');
});

test('computeSummaryStats aggregates all-time and date-scoped proxies plus today’s absence types', () => {
  const teachers = [
    mkTeacher('t1', 'One', ['Math'], { empId: '10001' }),
    mkTeacher('t2', 'Two', ['Physics'], { empId: '10002' }),
    mkTeacher('t3', 'Three', ['ICT'], { empId: '10003' }),
  ];
  const assignments = [
    { id: 'a1', date: DATE, absentTeacherId: 't1', proxyTeacherId: 't1', status: 'ASSIGNED' },
    { id: 'a2', date: DATE, absentTeacherId: 't1', proxyTeacherId: 't1', status: 'APPROVED' },
    { id: 'a3', date: '2026-04-13', absentTeacherId: 't2', proxyTeacherId: 't2', status: 'ASSIGNED' },
    { id: 'a4', date: DATE, absentTeacherId: 't2', proxyTeacherId: 't2', status: 'CANCELLED' },
    { id: 'a5', date: DATE, absentTeacherId: 't3', proxyTeacherId: 't3', status: 'ASSIGNED' },
  ];
  const absences = [
    { id: 'ab1', date: DATE, teacherId: 't1', type: 'Early Leave' },
    { id: 'ab2', date: DATE, teacherId: 't2', type: 'Late Coming' },
    { id: 'ab3', date: DATE, teacherId: 't3', type: 'Absent' },
    { id: 'ab4', date: '2026-04-13', teacherId: 't1', type: 'Absent' }, // not today
  ];
  const rows = computeSummaryStats({ teachers, assignments, absences, date: DATE });
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));

  assert.equal(byId.t1.proxyTotal, 2); // cancelled a4 ignored
  assert.equal(byId.t1.proxyToday, 2);
  assert.equal(byId.t1.earlyLeaveToday, 1);
  assert.equal(byId.t1.lateComingToday, 0);
  assert.equal(byId.t1.absentCount, 0);
  assert.equal(byId.t2.proxyTotal, 1); // only 4/13 counts; a4 cancelled
  assert.equal(byId.t2.proxyToday, 0);
  assert.equal(byId.t2.lateComingToday, 1);
  assert.equal(byId.t3.proxyTotal, 1);
  assert.equal(byId.t3.proxyToday, 1);
  assert.equal(byId.t3.absentCount, 1);
  assert.equal(byId.t1.earlyLeaveToday, 1);
});

test('date helpers validate ISO dates and shift across month/year boundaries', () => {
  assert.equal(isValidDateString('2027-01-01'), true);
  assert.equal(isValidDateString('2026-02-29'), false); // not a leap year
  assert.equal(isValidDateString('2024-02-29'), true);
  assert.equal(isValidDateString('2027-13-01'), false);
  assert.equal(isValidDateString('01-01-2027'), false);
  assert.equal(isValidDateString(''), false);
  assert.equal(isValidDateString(null), false);

  assert.equal(shiftDate('2027-01-01', 1), '2027-01-02');
  assert.equal(shiftDate('2027-01-01', -1), '2026-12-31');
  assert.equal(shiftDate('2027-03-01', -1), '2027-02-28');
  assert.equal(shiftDate('2024-03-01', -1), '2024-02-29');
  assert.equal(shiftDate('2027-12-31', 1), '2028-01-01');
  assert.equal(shiftDate('bad-date', 1), null);
  assert.equal(shiftDate(null, 1), null);
});

test('ytdRange and monthRange compute inclusive, UTC-safe bounds', () => {
  assert.deepEqual(ytdRange('2027-03-15'), { fromDate: '2027-01-01', toDate: '2027-03-15' });
  assert.deepEqual(ytdRange('2027-01-01'), { fromDate: '2027-01-01', toDate: '2027-01-01' });
  assert.deepEqual(ytdRange('invalid'), { fromDate: null, toDate: null });

  assert.deepEqual(monthRange('2027-01'), { fromDate: '2027-01-01', toDate: '2027-01-31' });
  assert.deepEqual(monthRange('2027-02'), { fromDate: '2027-02-01', toDate: '2027-02-28' });
  assert.deepEqual(monthRange('2028-02'), { fromDate: '2028-02-01', toDate: '2028-02-29' }); // leap year
  assert.deepEqual(monthRange('2027-12'), { fromDate: '2027-12-01', toDate: '2027-12-31' });
  assert.deepEqual(monthRange('2027-13'), { fromDate: null, toDate: null });
});

test('computePeriodSummary respects inclusive [fromDate, toDate], ignores CANCELLED, and scopes absence types to the same range', () => {
  const teachers = [
    mkTeacher('t1', 'Alpha', [], { empId: '10001' }),
    mkTeacher('t2', 'Beta', [], { empId: '10002' }),
  ];
  const assignments = [
    { id: 'a1', date: '2026-12-31', proxyTeacherId: 't1', status: 'APPROVED' }, // before YTD start
    { id: 'a2', date: '2027-01-01', proxyTeacherId: 't1', status: 'APPROVED' }, // boundary fromDate (counted)
    { id: 'a3', date: '2027-01-15', proxyTeacherId: 't1', status: 'ASSIGNED' }, // inside (counted)
    { id: 'a4', date: '2027-01-31', proxyTeacherId: 't1', status: 'CANCELLED' }, // cancelled (ignored)
    { id: 'a5', date: '2027-01-20', proxyTeacherId: 't2', status: 'ASSIGNED' }, // other teacher
    { id: 'a6', date: '2027-01-20', proxyTeacherId: null, status: 'UNASSIGNED' }, // no proxy teacher
    { id: 'a7', date: '2027-02-01', proxyTeacherId: 't1', status: 'ASSIGNED' }, // after January
    { id: 'a8', date: '2027-01-31', proxyTeacherId: 't2', status: 'APPROVED' }, // toDate boundary for January
  ];
  const absences = [
    { id: 'ab1', date: '2027-01-05', teacherId: 't1', type: 'Early Leave' },
    { id: 'ab2', date: '2027-01-06', teacherId: 't1', type: 'Late Coming' },
    { id: 'ab3', date: '2027-01-31', teacherId: 't1', type: 'Absent' }, // boundary included
    { id: 'ab4', date: '2026-12-20', teacherId: 't1', type: 'Absent' }, // before range
    { id: 'ab5', date: '2027-02-03', teacherId: 't1', type: 'Early Leave' }, // after range
  ];

  const jan = computePeriodSummary({ teachers, assignments, absences, fromDate: '2027-01-01', toDate: '2027-01-31' });
  const byId = Object.fromEntries(jan.map((r) => [r.id, r]));
  assert.equal(byId.t1.proxyTotal, 2); // a2 + a3 only
  assert.equal(byId.t2.proxyTotal, 2); // a5 + a8
  assert.equal(byId.t1.earlyLeave, 1);
  assert.equal(byId.t1.lateComing, 1);
  assert.equal(byId.t1.absentCount, 1); // type 'Absent' only, not Early Leave/Late Coming

  const ytd = ytdRange('2027-01-20');
  const ytdRows = computePeriodSummary({ teachers, assignments, absences, ...ytd });
  const ytdById = Object.fromEntries(ytdRows.map((r) => [r.id, r]));
  assert.equal(ytdById.t1.proxyTotal, 2); // includes 1 Jan, excludes 31 Dec and Feb
  assert.equal(ytdById.t2.proxyTotal, 1); // excludes 31 Jan (after toDate 20 Jan)
});

test('Summary default Emp ID sort is ascending numeric-aware with blank Emp IDs last', () => {
  const rows = [
    { id: 'e1', empId: '10195', name: 'Last numeric' },
    { id: 'e2', empId: '10004', name: 'First numeric' },
    { id: 'e3', empId: '10010', name: 'Middle numeric' },
    { id: 'e4', empId: '', name: 'Blank B' },
    { id: 'e5', empId: '', name: 'Blank A' },
  ];
  const sorted = sortByDir(rows, 'empId', 'asc', (r) => r.empId || '\uffff');
  assert.deepEqual(sorted.map((r) => r.id), ['e2', 'e3', 'e1', 'e4', 'e5']);
});
