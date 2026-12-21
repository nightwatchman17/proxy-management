import { validateCandidate, buildTeacherDayLoad, totalLoad, teacherHasSubject } from './validation.js';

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
  for (const slot of affectedSlots) {
    if (alreadyAssignedSlotIds.has(slot.id)) {
      skipped.push({ routineSlotId: slot.id, reason: 'Assignment already exists for this slot/date' });
      continue;
    }
    workItems.push(slot);
  }

  const decorated = workItems.map((slot) => ({ slot, eligibleCount: countEligible(slot) }));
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

  return {
    assignments: newAssignments,
    summary: {
      date,
      day,
      absentTeacherCount: absentTeacherIds.size,
      affectedClassCount: affectedSlots.length,
      generatedCount: newAssignments.length,
      assignedCount: newAssignments.filter((a) => a.status === 'ASSIGNED').length,
      unassignedCount: newAssignments.filter((a) => a.status === 'UNASSIGNED').length,
      skippedDuplicateCount: skipped.length,
      skipped,
    },
  };
}

function timeToMinutesSafe(hhmm) {
  const m = /^([0-9]{1,2}):([0-9]{2})$/.exec(String(hhmm || ''));
  if (!m) return Number.MAX_SAFE_INTEGER;
  return Number(m[1]) * 60 + Number(m[2]);
}
