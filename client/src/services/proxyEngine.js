import {
  validateCandidate,
  buildTeacherDayLoad,
  totalLoad,
  teacherHasSubject,
  classAssignmentKey,
} from './validation.js';

/**
 * Pure proxy assignment engine. No I/O, no localStorage, no UI.
 *
 * @param {Object} input
 * @param {string} input.date - YYYY-MM-DD
 * @param {string} input.day - day name matching routine.day
 * @param {Array}  input.teachers
 * @param {Array}  input.routines
 * @param {Array}  input.absentTeacherIds
 * @param {Array}  input.existingAssignments
 * @param {number} input.maxDailyClasses
 * @returns {{ assignments: Array, summary: Object }}
 */
export function generateProxyPlan(input) {
  const {
    date,
    day,
    teachers,
    routines,
    absentTeacherIds: absentList,
    existingAssignments = [],
    maxDailyClasses = 5,
  } = input;

  const absentTeacherIds = new Set(absentList || []);
  const teachersById = new Map(teachers.map((t) => [t.id, t]));
  const activeTeachers = teachers.filter((t) => t.active);
  const affectedSlots = routines.filter((s) => s.day === day && absentTeacherIds.has(s.teacherId));

  const existingForDate = existingAssignments.filter((a) => a.date === date && a.status !== 'CANCELLED');
  const alreadyAssignedSlotIds = new Set(existingForDate.map((a) => a.routineSlotId));
  const alreadyAssignedClassKeys = new Set(existingForDate.map((a) => classAssignmentKey(a)));
  const affectedClassKeys = new Set(affectedSlots.map((slot) => classAssignmentKey({ ...slot, date })));

  const dayRoutines = routines.filter((s) => s.day === day);
  const loadMap = buildTeacherDayLoad({ date, routines: dayRoutines, assignments: existingAssignments });

  const countEligible = (slot) => {
    let count = 0;
    for (const c of activeTeachers) {
      const v = validateCandidate({ candidate: c, slot, date, absentTeacherIds, loadMap, maxDailyClasses });
      if (v.ok) count++;
    }
    return count;
  };

  const workItems = [];
  const skipped = [];
  const seenClassKeys = new Set();
  for (const slot of affectedSlots) {
    const classKey = classAssignmentKey({ ...slot, date });
    if (alreadyAssignedSlotIds.has(slot.id)) {
      skipped.push({
        routineSlotId: slot.id,
        reason: 'Assignment already exists for this slot/date',
        type: 'existing-slot',
      });
      continue;
    }
    if (alreadyAssignedClassKeys.has(classKey)) {
      skipped.push({
        routineSlotId: slot.id,
        reason: 'A proxy is already assigned for this class/date',
        type: 'duplicate-class',
      });
      continue;
    }
    if (seenClassKeys.has(classKey)) {
      skipped.push({
        routineSlotId: slot.id,
        reason: 'A proxy is already assigned for this class/date',
        type: 'duplicate-class',
      });
      continue;
    }
    seenClassKeys.add(classKey);
    workItems.push({ slot, classKey });
  }

  // A class is managed once per day. Keep its earliest slot as the representative.
  const earliestByClass = new Map();
  for (const item of workItems) {
    const current = earliestByClass.get(item.classKey);
    if (!current || compareSlotOrder(item.slot, current.slot) < 0) {
      earliestByClass.set(item.classKey, item);
    }
  }
  const keptItems = new Set(earliestByClass.values());
  for (const item of workItems) {
    if (!keptItems.has(item)) {
      skipped.push({
        routineSlotId: item.slot.id,
        reason: 'Another slot already covers this class/date',
        type: 'duplicate-class',
      });
    }
  }

  // The engine only schedules the kept one-per-class items.
  // Anything the caller already-saved on the same class/date is left untouched.
  const decorated = [...keptItems].map(({ slot }) => ({ slot, eligibleCount: countEligible(slot) }));
  decorated.sort((a, b) => {
    if (a.eligibleCount !== b.eligibleCount) return a.eligibleCount - b.eligibleCount;
    const ta = timeToMinutesSafe(a.slot.startTime);
    const tb = timeToMinutesSafe(b.slot.startTime);
    if (ta !== tb) return ta - tb;
    const ca = String(a.slot.className || '').localeCompare(String(b.slot.className || ''));
    if (ca !== 0) return ca;
    return String(a.slot.id).localeCompare(String(b.slot.id));
  });

  const newAssignments = [];

  for (const { slot } of decorated) {
    const candidates = [];

    for (const candidate of activeTeachers) {
      const v = validateCandidate({ candidate, slot, date, absentTeacherIds, loadMap, maxDailyClasses });
      if (!v.ok) continue;

      const entry = loadMap.get(candidate.id) || { regular: [], proxies: [] };
      candidates.push({
        candidate,
        subjectMatch: teacherHasSubject(candidate, slot.subject) ? 1 : 0,
        load: totalLoad(entry),
        proxyCountToday: (entry.proxies || []).filter((p) => p.status !== 'CANCELLED').length,
        name: String(candidate.name || '').toLowerCase(),
        id: String(candidate.id),
      });
    }

    candidates.sort((a, b) => {
      if (b.subjectMatch !== a.subjectMatch) return b.subjectMatch - a.subjectMatch;
      if (a.load !== b.load) return a.load - b.load;
      if (a.proxyCountToday !== b.proxyCountToday) return a.proxyCountToday - b.proxyCountToday;
      if (a.name !== b.name) return a.name.localeCompare(b.name);
      return a.id.localeCompare(b.id);
    });

    const chosen = candidates[0]?.candidate || null;
    const absentTeacher = teachersById.get(slot.teacherId);

    const assignment = {
      date,
      routineSlotId: slot.id,
      absentTeacherId: slot.teacherId,
      absentTeacherName: absentTeacher?.name || slot.teacherName || slot.teacherId,
      className: slot.className,
      section: slot.section || '',
      subject: slot.subject,
      periodLabel: slot.periodLabel || '',
      startTime: slot.startTime,
      endTime: slot.endTime,
      version: slot.version || '',
      proxyTeacherId: chosen ? chosen.id : null,
      proxyTeacherName: chosen ? chosen.name : null,
      status: chosen ? 'ASSIGNED' : 'UNASSIGNED',
      note: chosen ? '' : 'No eligible teacher available (constraints: absence/limit/time/active).',
      _meta: {
        eligibleCount: candidates.length,
        subjectMatched: chosen ? teacherHasSubject(chosen, slot.subject) : false,
      },
    };

    newAssignments.push(assignment);

    if (chosen) {
      if (!loadMap.has(chosen.id)) loadMap.set(chosen.id, { regular: [], proxies: [] });
      loadMap.get(chosen.id).proxies.push({ ...assignment, id: `__plan__${slot.id}`, status: 'ASSIGNED' });
    }
  }

  // Group the review list by absent teacher, then by time, so one teacher's
  // proxies stay together before the next teacher's.
  newAssignments.sort((a, b) =>
    String(a.absentTeacherName || '').localeCompare(String(b.absentTeacherName || '')) ||
    timeToMinutesSafe(a.startTime) - timeToMinutesSafe(b.startTime) ||
    String(a.className || '').localeCompare(String(b.className || '')) ||
    String(a.routineSlotId).localeCompare(String(b.routineSlotId))
  );

  return {
    assignments: newAssignments,
    summary: {
      date,
      day,
      absentTeacherCount: absentTeacherIds.size,
      affectedClassCount: affectedClassKeys.size,
      generatedClassCount: keptItems.size,
      generatedCount: newAssignments.length,
      assignedCount: newAssignments.filter((a) => a.status === 'ASSIGNED').length,
      unassignedCount: newAssignments.filter((a) => a.status === 'UNASSIGNED').length,
      skippedDuplicateCount: skipped.length,
      skippedDuplicateClassCount: skipped.filter((s) => s.type === 'duplicate-class').length,
      skipped,
    },
  };
}

function compareSlotOrder(a, b) {
  const startDiff = timeToMinutesSafe(a.startTime) - timeToMinutesSafe(b.startTime);
  if (startDiff !== 0) return startDiff;
  const endDiff = timeToMinutesSafe(a.endTime) - timeToMinutesSafe(b.endTime);
  if (endDiff !== 0) return endDiff;
  const periodDiff = String(a.periodLabel || '').localeCompare(String(b.periodLabel || ''));
  if (periodDiff !== 0) return periodDiff;
  const versionDiff = String(a.version || '').localeCompare(String(b.version || ''));
  if (versionDiff !== 0) return versionDiff;
  const subjectDiff = String(a.subject || '').localeCompare(String(b.subject || ''));
  if (subjectDiff !== 0) return subjectDiff;
  return String(a.id).localeCompare(String(b.id));
}

function timeToMinutesSafe(hhmm) {
  const m = /^([0-9]{1,2}):([0-9]{2})$/.exec(String(hhmm || ''));
  if (!m) return Number.MAX_SAFE_INTEGER;
  return Number(m[1]) * 60 + Number(m[2]);
}
