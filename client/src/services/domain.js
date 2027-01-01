/**
 * Shared, pure domain logic used identically by the localStorage adapter
 * (`repositories/index.js` + `repositories/store.js`) and the Firestore adapter
 * (`repositories/firebaseStore.js`).
 *
 * No React, no localStorage, no Firestore imports — safe to unit test in Node.
 */
import {
  buildTeacherDayLoad,
  validateCandidate,
  totalLoad,
  teacherHasSubject,
  classAssignmentKey,
  hasDuplicateActiveClassAssignment,
} from './validation.js';
import { toMinutes } from '../utils/time.js';
import { isValidDateString } from '../utils/format.js';

export const SEED_VERSION = 2;

export const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WORK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
export const HHMM_RE = /^\d{2}:\d{2}$/;

export const ABSENCE_TYPES = ['Absent', 'Early Leave', 'Late Coming'];

/** Normalize any absence-type input to one of ABSENCE_TYPES. */
export function normalizeAbsenceType(type) {
  const t = String(type ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (['early leave', 'early-leave', 'el'].includes(t)) return 'Early Leave';
  if (['late coming', 'late-coming', 'lc'].includes(t)) return 'Late Coming';
  return 'Absent';
}

export const ABSENCE_TYPE_SHORT = { 'Absent': 'A', 'Early Leave': 'EL', 'Late Coming': 'LC' };

export const asArray = (v) => (Array.isArray(v) ? v : []);
export const str = (v) => String(v ?? '').trim();
export const list = (v) => {
  const arr = Array.isArray(v) ? v : String(v || '').split(',');
  const out = [];
  for (const item of arr) {
    const s = str(item);
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out;
};

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export function dayNameFromDate(dateStr) {
  const s = str(dateStr);
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : new Date().toISOString().slice(0, 10);
  const d = new Date(`${iso}T00:00:00Z`);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return DAYS_OF_WEEK[safe.getUTCDay()];
}

export function normalizeDay(day) {
  const s = str(day);
  if (!s) return '';
  const map = {
    sun: 'Sunday', sunday: 'Sunday',
    mon: 'Monday', monday: 'Monday',
    tue: 'Tuesday', tues: 'Tuesday', tuesday: 'Tuesday',
    wed: 'Wednesday', wednesday: 'Wednesday',
    thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', thursday: 'Thursday',
    fri: 'Friday', friday: 'Friday',
    sat: 'Saturday', saturday: 'Saturday',
  };
  return map[s.toLowerCase()] || s;
}

export function isValidTimeInterval(start, end) {
  if (!HHMM_RE.test(str(start)) || !HHMM_RE.test(str(end))) return false;
  try {
    return toMinutes(str(start)) < toMinutes(str(end));
  } catch {
    return false;
  }
}

export function normalizeTeacher(p = {}, fallbackId) {
  const rawMax = p.maxDailyClasses === '' || p.maxDailyClasses === null || p.maxDailyClasses === undefined
    ? NaN
    : Number(p.maxDailyClasses);
  return {
    id: str(p.id) || fallbackId,
    empId: str(p.empId),
    name: str(p.name),
    subjects: list(p.subjects),
    active: p.active !== false,
    phone: str(p.phone),
    email: str(p.email),
    position: str(p.position),
    maxDailyClasses: Number.isFinite(rawMax) ? rawMax : null,
  };
}

export function normalizeRoutine(p = {}, fallbackId) {
  return {
    id: str(p.id) || fallbackId,
    teacherId: str(p.teacherId),
    teacherName: str(p.teacherName),
    day: normalizeDay(p.day),
    version: str(p.version),
    className: str(p.className),
    section: str(p.section),
    subject: str(p.subject),
    periodLabel: str(p.periodLabel),
    startTime: str(p.startTime),
    endTime: str(p.endTime),
    room: str(p.room),
  };
}

export function validateRoutine(r) {
  for (const key of ['teacherId', 'day', 'version', 'className', 'subject', 'startTime', 'endTime']) {
    if (!str(r[key])) throw new Error(`${key} is required`);
  }
  let sMin;
  let eMin;
  try {
    if (!HHMM_RE.test(str(r.startTime)) || !HHMM_RE.test(str(r.endTime))) throw new Error('format');
    sMin = toMinutes(str(r.startTime));
    eMin = toMinutes(str(r.endTime));
  } catch {
    throw new Error('startTime and endTime must be valid 24-hour times (HH:MM)');
  }
  if (sMin >= eMin) throw new Error('startTime must be before endTime');
  return true;
}

export function assertUniqueEmpId(teachers, empId, excludeId = null) {
  const e = str(empId);
  if (!e) return true; // Blank Emp IDs are allowed (routine-only / custom teachers).
  const clash = asArray(teachers).find((t) => t.id !== excludeId && str(t.empId) === e);
  if (clash) throw new Error(`Emp ID ${e} already belongs to ${clash.name || clash.id}`);
  return true;
}

/**
 * Seed ownership predicates used by migrations. User-created teachers (`t_*` other
 * than legacy `t_028`) and user routines (`r_*`) are NEVER treated as seed-owned.
 */
export function isSeedOwnedTeacher(t) {
  const id = str(t?.id);
  return id.startsWith('emp_') || id.startsWith('extra_') || id === 't_028';
}

export function isSeedOwnedRoutine(r) {
  const id = str(r?.id);
  return /^(ndmsc|jidsc)-b/.test(id) || id.startsWith('sr_');
}

/**
 * Legacy v1 extra teacher ids -> canonical v2 teacher ids (99-teacher seed).
 * Used to remap historical absences/assignments so proxy totals stay attached
 * to the right person after replacing the old 25-extra seed with the 10 true extras.
 */
export const LEGACY_TEACHER_ID_REMAP = {
  extra_abrahim: 'emp_10009',
  extra_ahsanhabib: 'emp_10182',
  extra_alaminsheik: 'emp_10088',
  extra_delowar: 'emp_10111',
  extra_farhanahaque: 'emp_10027',
  extra_farukul: 'emp_10149',
  extra_faysal: 'emp_10104',
  extra_honey: 'emp_10159',
  extra_mahmudul: 'emp_10191',
  extra_masfihamehjabin: 'extra_masfiha_mehjabin',
  extra_mazharulmanik: 'extra_mazharul_manik',
  extra_meherab: 'emp_10157',
  extra_mesbahuzzaman: 'emp_10195',
  extra_momota: 'emp_10017',
  extra_sanjib: 'emp_10025',
  extra_shorif: 'emp_10116',
};

/**
 * Preserve historical absences & assignments across seed upgrades:
 * - remaps legacy extra teacher IDs to canonical IDs/names where known
 * - dedupes absences on (date, teacherId) after remap
 * - keeps deactivated (`active: false`) stub records ONLY for old seed teachers still
 *   referenced by history and absent from the new seed (e.g. Sazedul in old saved
 *   assignments), so historical proxy credits never become orphaned. `active: false`
 *   guarantees the engine never auto-assigns them again.
 * Returns { absences, assignments, extraStubs } (pure — does not mutate inputs).
 */
export function preserveHistoryAcrossSeed({ absences = [], assignments = [], oldTeachers = [], seedTeachers = [] }) {
  const seedIds = new Set(seedTeachers.map((t) => t.id));
  const seedById = new Map(seedTeachers.map((t) => [t.id, t]));
  const oldById = new Map(oldTeachers.map((t) => [t.id, t]));
  const mapId = (id) => {
    if (!id) return id;
    if (seedIds.has(id)) return id;
    const remapped = LEGACY_TEACHER_ID_REMAP[id] || id;
    return remapped;
  };
  const syncName = (id, fallbackName) => seedById.get(id)?.name || fallbackName || id;

  const mappedAbsences = asArray(absences).map((a) => {
    const teacherId = mapId(a.teacherId);
    return { ...a, teacherId, type: normalizeAbsenceType(a.type) };
  });
  // Dedupe absences on (date, teacherId) keeping earliest created.
  const sortedMappedAbsences = [...mappedAbsences].sort((a, b) =>
    String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  );
  const seenAbs = new Set();
  const dedupAbsences = [];
  for (const a of sortedMappedAbsences) {
    const key = `${a.date}|${a.teacherId}`;
    if (seenAbs.has(key)) continue;
    seenAbs.add(key);
    dedupAbsences.push(a);
  }

  const mappedAssignments = asArray(assignments).map((a) => {
    const absentTeacherId = mapId(a.absentTeacherId);
    const proxyTeacherId = a.proxyTeacherId ? mapId(a.proxyTeacherId) : null;
    return {
      ...a,
      absentTeacherId,
      absentTeacherName: syncName(absentTeacherId, a.absentTeacherName),
      proxyTeacherId,
      proxyTeacherName: proxyTeacherId ? syncName(proxyTeacherId, a.proxyTeacherName) : null,
    };
  });

  const referencedIds = new Set();
  for (const a of dedupAbsences) referencedIds.add(a.teacherId);
  for (const a of mappedAssignments) {
    referencedIds.add(a.absentTeacherId);
    if (a.proxyTeacherId) referencedIds.add(a.proxyTeacherId);
  }

  const extraStubs = [];
  for (const id of referencedIds) {
    if (!id || seedIds.has(id) || !oldById.has(id)) continue;
    const old = oldById.get(id);
    if (!isSeedOwnedTeacher(old)) continue; // never stub custom `t_*` teachers
    extraStubs.push(normalizeTeacher({ ...old, id, active: false }, id));
  }

  return { absences: dedupAbsences, assignments: mappedAssignments, extraStubs };
}

/**
 * Per-teacher proxy & routine statistics.
 *
 * Counting contract (identical everywhere):
 * - `proxyTotal`: all-time non-CANCELLED assignments with proxyTeacherId === t.id
 *   (ASSIGNED and APPROVED each count once per row; UNASSIGNED has null proxy;
 *    CANCELLED never counts; approving/updating in place never creates extra rows).
 * - `proxyToday`: same filter restricted to `date`.
 * - `regularToday`: routine slots on weekday of `date`.
 * - `weeklyRegular`: all routine slots of the teacher across the week.
 * - `totalToday`: regularToday + proxyToday.
 */
export function computeTeacherStats({
  teachers = [],
  routines = [],
  assignments = [],
  absences = [],
  date,
  maxDailyClasses = 5,
}) {
  const target = str(date) || new Date().toISOString().slice(0, 10);
  const day = dayNameFromDate(target);
  const defaultMax = Number.isFinite(Number(maxDailyClasses)) ? Number(maxDailyClasses) : 5;

  const regularTodayMap = new Map();
  const weeklyRegularMap = new Map();
  for (const r of asArray(routines)) {
    if (!r.teacherId) continue;
    weeklyRegularMap.set(r.teacherId, (weeklyRegularMap.get(r.teacherId) || 0) + 1);
    if (r.day === day) regularTodayMap.set(r.teacherId, (regularTodayMap.get(r.teacherId) || 0) + 1);
  }

  const proxyTotalMap = new Map();
  const proxyTodayMap = new Map();
  for (const a of asArray(assignments)) {
    if (!a.proxyTeacherId || a.status === 'CANCELLED') continue;
    proxyTotalMap.set(a.proxyTeacherId, (proxyTotalMap.get(a.proxyTeacherId) || 0) + 1);
    if (a.date === target) proxyTodayMap.set(a.proxyTeacherId, (proxyTodayMap.get(a.proxyTeacherId) || 0) + 1);
  }

  const absentSet = new Set(asArray(absences).filter((a) => a.date === target).map((a) => a.teacherId));
  const absentByType = new Map(); // teacherId -> { Absent, Early Leave, Late Coming }
  for (const a of asArray(absences)) {
    if (a.date !== target) continue;
    const type = normalizeAbsenceType(a.type);
    if (!absentByType.has(a.teacherId)) absentByType.set(a.teacherId, { 'Absent': 0, 'Early Leave': 0, 'Late Coming': 0 });
    const m = absentByType.get(a.teacherId);
    m[type] = (m[type] || 0) + 1;
  }

  return asArray(teachers).map((t) => {
    const regularToday = regularTodayMap.get(t.id) || 0;
    const weeklyRegular = weeklyRegularMap.get(t.id) || 0;
    const proxyToday = proxyTodayMap.get(t.id) || 0;
    const proxyTotal = proxyTotalMap.get(t.id) || 0;
    const counts = absentByType.get(t.id) || { 'Absent': 0, 'Early Leave': 0, 'Late Coming': 0 };
    const effectiveMax = Number.isFinite(t.maxDailyClasses) ? t.maxDailyClasses : defaultMax;
    return {
      ...t,
      regularToday,
      weeklyRegular,
      proxyToday,
      proxyTotal,
      totalToday: regularToday + proxyToday,
      absentToday: absentSet.has(t.id),
      absentCount: counts['Absent'] + counts['Early Leave'] + counts['Late Coming'],
      earlyLeaveToday: counts['Early Leave'],
      lateComingToday: counts['Late Coming'],
      maxDailyClassesOverride: Number.isFinite(t.maxDailyClasses) ? t.maxDailyClasses : null,
      maxDailyClasses: effectiveMax,
    };
  });
}

/**
 * Per-teacher summary across ALL dates (proxy totals) plus today's absence-type counts.
 * Returns rows with: id, empId, name, position, active, proxyTotal (all-time),
 * proxyToday, earlyLeaveToday, lateComingToday, absentCount.
 */
export function computeSummaryStats({ teachers = [], assignments = [], absences = [], date = null }) {
  const today = str(date) || new Date().toISOString().slice(0, 10);
  const allTimeRows = computePeriodSummary({ teachers, assignments, absences });
  const todayRows = computePeriodSummary({ teachers, assignments, absences, fromDate: today, toDate: today });
  return allTimeRows.map((row, i) => ({
    id: row.id,
    empId: row.empId,
    name: row.name,
    position: row.position,
    active: row.active,
    proxyTotal: row.proxyTotal,
    proxyToday: todayRows[i].proxyTotal,
    earlyLeaveToday: todayRows[i].earlyLeave,
    lateComingToday: todayRows[i].lateComing,
    absentCount: todayRows[i].absentCount,
  }));
}

/**
 * Inclusive [fromDate, toDate] per-teacher summary.
 * - proxyTotal counts non-CANCELLED assignments with a proxyTeacherId in range
 *   (matches computeTeacherStats proxyToday/proxyTotal rules).
 * - earlyLeave / lateComing / absentCount are absence-type counts in the same range.
 * Omitting bounds leaves that side open-ended.
 */
export function computePeriodSummary({ teachers = [], assignments = [], absences = [], fromDate = null, toDate = null }) {
  const start = isValidDateString(fromDate) ? fromDate : null;
  const end = isValidDateString(toDate) ? toDate : null;
  const inPeriod = (d) => {
    if (!isValidDateString(d)) return false;
    if (start && d < start) return false;
    if (end && d > end) return false;
    return true;
  };

  const proxyCounts = new Map();
  for (const a of asArray(assignments)) {
    if (!a?.proxyTeacherId || a.status === 'CANCELLED') continue;
    if (!inPeriod(a.date)) continue;
    proxyCounts.set(a.proxyTeacherId, (proxyCounts.get(a.proxyTeacherId) || 0) + 1);
  }

  const absCounts = new Map(); // teacherId -> { early, late, absent }
  for (const a of asArray(absences)) {
    if (!a?.teacherId || !inPeriod(a.date)) continue;
    const type = normalizeAbsenceType(a.type);
    if (!absCounts.has(a.teacherId)) absCounts.set(a.teacherId, { early: 0, late: 0, absent: 0 });
    const c = absCounts.get(a.teacherId);
    if (type === 'Early Leave') c.early += 1;
    else if (type === 'Late Coming') c.late += 1;
    else c.absent += 1;
  }

  return asArray(teachers).map((t) => {
    const c = absCounts.get(t.id) || { early: 0, late: 0, absent: 0 };
    return {
      id: t.id,
      empId: t.empId || '',
      name: t.name || '',
      position: t.position || '',
      active: t.active !== false,
      proxyTotal: proxyCounts.get(t.id) || 0,
      earlyLeave: c.early,
      lateComing: c.late,
      absentCount: c.absent,
    };
  });
}

/**
 * Pick the best proxy candidate using the exact scoring of proxyEngine.js:
 *   subjectMatch desc -> totalLoad(entry) asc -> proxyCountToday asc -> name asc -> id asc
 * while passing `ignoreAssignmentId` to validateCandidate (so a row being
 * regenerated/replaced never conflicts with or counts against itself).
 */
export function pickProxyCandidate({
  slot,
  date,
  teachers,
  absentTeacherIds,
  loadMap,
  maxDailyClasses = 5,
  ignoreAssignmentId = null,
}) {
  const absentSet = absentTeacherIds instanceof Set ? absentTeacherIds : new Set(asArray(absentTeacherIds));
  const candidates = [];
  for (const candidate of asArray(teachers).filter((t) => t.active)) {
    const v = validateCandidate({
      candidate,
      slot,
      date,
      absentTeacherIds: absentSet,
      loadMap,
      maxDailyClasses,
      ignoreAssignmentId,
    });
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
  candidates.sort((a, b) =>
    (b.subjectMatch - a.subjectMatch) ||
    (a.load - b.load) ||
    (a.proxyCountToday - b.proxyCountToday) ||
    a.name.localeCompare(b.name) ||
    a.id.localeCompare(b.id)
  );
  return candidates[0]?.candidate || null;
}

export function resolveAssignmentSlot(existing, routines, date) {
  const found = asArray(routines).find((r) => r.id === existing.routineSlotId);
  return {
    id: existing.routineSlotId,
    teacherId: found?.teacherId || existing.absentTeacherId,
    day: dayNameFromDate(date || existing.date),
    startTime: existing.startTime || found?.startTime || '',
    endTime: existing.endTime || found?.endTime || '',
    className: existing.className || found?.className || '',
    section: existing.section ?? found?.section ?? '',
    subject: existing.subject || found?.subject || '',
    periodLabel: existing.periodLabel || found?.periodLabel || '',
    version: existing.version || found?.version || '',
  };
}

/**
 * Recommend a proxy teacher for a target slot/assignment without touching I/O.
 * - Excludes `ignoreAssignmentId` from the load map (no self time/load penalty)
 * - Includes other non-cancelled staged rows' proxy loads as synthetic busy entries
 * - Treats saved absences on `date` plus the slot's regular teacher as absent
 */
export function recommendProxyForRow({
  date,
  slot,
  teachers,
  routines,
  assignments = [],
  absences = [],
  maxDailyClasses = 5,
  ignoreAssignmentId = null,
  stagedRows = [],
  currentStagedId = null,
}) {
  const day = dayNameFromDate(date);
  const dayRoutines = asArray(routines).filter((r) => r.day === day);
  const otherStaged = asArray(stagedRows)
    .filter((r) => r && r.id !== currentStagedId && r.status !== 'CANCELLED' && r.proxyTeacherId)
    .map((r) => ({ ...r, date, status: r.status || 'ASSIGNED' }));
  const baseAssignments = asArray(assignments).filter((a) => a.id !== ignoreAssignmentId);
  const loadMap = buildTeacherDayLoad({
    date,
    routines: dayRoutines,
    assignments: [...baseAssignments, ...otherStaged],
  });
  const absentTeacherIds = new Set(asArray(absences).filter((a) => a.date === date).map((a) => a.teacherId));
  if (slot.teacherId) absentTeacherIds.add(slot.teacherId);

  return pickProxyCandidate({
    slot,
    date,
    teachers,
    absentTeacherIds,
    loadMap,
    maxDailyClasses,
    ignoreAssignmentId: null, // already excluded from loadMap above
  });
}

/**
 * Pure, all-or-nothing planner for `assignments.save` / `assignments.createMany`.
 *
 * Rules:
 * - Rows with status CANCELLED are ignored (never saved as active rows).
 * - Checks both routineSlotId and classAssignmentKey (date|className|section) against
 *   existing non-cancelled rows AND earlier rows in the same batch.
 * - Validates each proxy candidate against loadMap containing only existing rows and
 *   already-accepted batch rows; failed rows never pollute loadMap or used sets.
 * - Any error makes the whole batch fail atomically: returns `toCreate: []` and `errors`.
 * - Rows in `toCreate` carry NO `plan_*` id and never carry status CANCELLED.
 */
export function planSaveAssignments({
  date,
  items,
  teachers,
  routines,
  absences = [],
  assignments = [],
  maxDailyClasses = 5,
}) {
  const target = str(date);
  const errors = [];
  const toCreate = [];
  if (!target) {
    return { toCreate: [], errors: [{ routineSlotId: '', className: '', absentTeacherName: '', error: 'date is required', reasons: ['date is required'] }] };
  }

  const day = dayNameFromDate(target);
  const teachersById = new Map(asArray(teachers).map((t) => [t.id, t]));
  const routinesById = new Map(asArray(routines).map((r) => [r.id, r]));
  const absentTeacherIds = new Set(asArray(absences).filter((a) => a.date === target).map((a) => a.teacherId));
  const loadMap = buildTeacherDayLoad({
    date: target,
    routines: asArray(routines).filter((r) => r.day === day),
    assignments: asArray(assignments),
  });

  const activeForDate = asArray(assignments).filter((a) => a.date === target && a.status !== 'CANCELLED');
  const usedSlots = new Set(activeForDate.map((a) => a.routineSlotId).filter(Boolean));
  const usedClassKeys = new Set(activeForDate.map((a) => classAssignmentKey(a)));

  const pushError = (row, slot, error, reasons = null) => {
    const slotTeacher = slot ? teachersById.get(slot.teacherId) : null;
    errors.push({
      routineSlotId: row.routineSlotId || slot?.id || '',
      className: slot?.className || str(row.className),
      absentTeacherName: row.absentTeacherName || slotTeacher?.name || slot?.teacherName || '',
      proxyTeacherId: row.proxyTeacherId || null,
      error,
      reasons: reasons && reasons.length ? reasons : [error],
    });
  };

  const inputRows = asArray(items).filter((a) => a && a.status !== 'CANCELLED');

  inputRows.forEach((a, idx) => {
    const slot = routinesById.get(a.routineSlotId);
    if (!slot) {
      pushError(a, null, `Routine slot ${a.routineSlotId || '(missing)'} not found`, [`Routine slot ${a.routineSlotId || '(missing)'} not found`]);
      return;
    }
    if (usedSlots.has(slot.id)) {
      pushError(a, slot, 'Assignment already exists for this slot/date', [
        `Class ${slot.className} (${slot.periodLabel || `${slot.startTime}-${slot.endTime}`}) already has an active assignment on ${target}`,
      ]);
      return;
    }
    const classKey = classAssignmentKey({ ...slot, date: target });
    if (usedClassKeys.has(classKey)) {
      pushError(a, slot, 'This class already has a proxy on this date', [
        `Class ${slot.className} already has a proxy on ${target} (one proxy per class per day)`,
      ]);
      return;
    }

    let candidate = null;
    if (a.proxyTeacherId) {
      candidate = teachersById.get(a.proxyTeacherId);
      if (!candidate) {
        pushError(a, slot, 'Proxy teacher not found', [`Proxy teacher ${a.proxyTeacherId} not found`]);
        return;
      }
      if (!isValidTimeInterval(slot.startTime, slot.endTime)) {
        pushError(a, slot, 'Invalid slot time interval', [`Slot times ${slot.startTime}-${slot.endTime} are invalid`]);
        return;
      }
      const v = validateCandidate({
        candidate,
        slot,
        date: target,
        absentTeacherIds,
        loadMap,
        maxDailyClasses,
      });
      if (!v.ok) {
        pushError(a, slot, `Cannot assign ${candidate.name}: ${v.reasons.join('; ')}`, v.reasons);
        return;
      }
    }

    // Row passed all checks — commit its reservations into batch state.
    usedSlots.add(slot.id);
    usedClassKeys.add(classKey);
    const hasProxy = Boolean(candidate);
    const rowStatus = hasProxy
      ? (a.status === 'APPROVED' ? 'APPROVED' : 'ASSIGNED')
      : 'UNASSIGNED';
    if (hasProxy) {
      if (!loadMap.has(candidate.id)) loadMap.set(candidate.id, { regular: [], proxies: [] });
      loadMap.get(candidate.id).proxies.push({
        id: `__batch_${idx}`,
        date: target,
        proxyTeacherId: candidate.id,
        startTime: slot.startTime,
        endTime: slot.endTime,
        className: slot.className,
        status: rowStatus,
      });
    }

    toCreate.push({
      date: target,
      routineSlotId: slot.id,
      absentTeacherId: slot.teacherId,
      absentTeacherName: teachersById.get(slot.teacherId)?.name || slot.teacherName || a.absentTeacherName || slot.teacherId,
      className: slot.className,
      section: slot.section || '',
      subject: slot.subject,
      periodLabel: slot.periodLabel || '',
      startTime: slot.startTime,
      endTime: slot.endTime,
      version: slot.version || '',
      proxyTeacherId: hasProxy ? candidate.id : null,
      proxyTeacherName: hasProxy ? candidate.name : null,
      status: rowStatus,
      note: str(a.note) || (hasProxy ? '' : 'No proxy teacher assigned.'),
    });
  });

  return { toCreate: errors.length ? [] : toCreate, errors };
}

/** Shared dashboard summary for `dashboard.daily(date)`. */
export function buildDailyDashboard({
  teachers = [],
  routines = [],
  assignments = [],
  absences = [],
  maxDailyClasses = 5,
  date,
}) {
  const target = str(date) || new Date().toISOString().slice(0, 10);
  const day = dayNameFromDate(target);
  const currentAbsences = asArray(absences).filter((a) => a.date === target);
  const allDateAssignments = asArray(assignments).filter((a) => a.date === target);
  const activeAssignments = allDateAssignments.filter((a) => a.status !== 'CANCELLED');

  const byStatus = { ASSIGNED: 0, UNASSIGNED: 0, APPROVED: 0 };
  for (const a of activeAssignments) {
    byStatus[a.status] = (byStatus[a.status] || 0) + 1;
  }

  const stats = computeTeacherStats({
    teachers, routines, assignments, absences, date: target, maxDailyClasses,
  });
  const workloads = stats.map((s) => ({
    teacherId: s.id,
    empId: s.empId || '',
    name: s.name,
    position: s.position || '',
    regular: s.regularToday,
    proxy: s.proxyToday,
    total: s.totalToday,
    weeklyRegular: s.weeklyRegular,
    proxyTotal: s.proxyTotal,
    proxyToday: s.proxyToday,
    absent: s.absentToday,
    active: s.active !== false,
    maxDailyClasses: s.maxDailyClasses,
  }));

  const busiest = [...workloads]
    .sort((a, b) => b.total - a.total || b.proxy - a.proxy || a.name.localeCompare(b.name))
    .slice(0, 5);

  const tmap = new Map(asArray(teachers).map((t) => [t.id, t]));
  const absentList = currentAbsences.map((a) => ({
    ...a,
    teacherName: tmap.get(a.teacherId)?.name || a.teacherName || a.teacherId,
    empId: tmap.get(a.teacherId)?.empId || '',
  }));

  return {
    date: target,
    day,
    totalTeachers: asArray(teachers).length,
    activeTeachers: asArray(teachers).filter((t) => t.active).length,
    absentTeachers: currentAbsences.length,
    routines: asArray(routines).length,
    todayRoutineCount: asArray(routines).filter((r) => r.day === day).length,
    assignments: activeAssignments.length,
    totalAssignments: allDateAssignments.length,
    byStatus,
    workloads,
    busiest,
    absentList,
    recentAbsences: absentList,
  };
}

export { hasDuplicateActiveClassAssignment, classAssignmentKey };
