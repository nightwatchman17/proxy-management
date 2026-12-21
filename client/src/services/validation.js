import { intervalsOverlap } from '../utils/time.js';

/**
 * Build teacherId -> { regular, proxies } load map for a date.
 * Cancelled proxies are ignored.
 */
export function buildTeacherDayLoad({ date, routines, assignments }) {
  const load = new Map();
  const ensure = (id) => {
    if (!load.has(id)) load.set(id, { regular: [], proxies: [] });
    return load.get(id);
  };

  for (const slot of routines) {
    if (slot.teacherId) ensure(slot.teacherId).regular.push(slot);
  }

  for (const a of assignments) {
    if (a.date !== date || !a.proxyTeacherId || a.status === 'CANCELLED') continue;
    ensure(a.proxyTeacherId).proxies.push(a);
  }

  return load;
}

export function totalLoad(entry) {
  if (!entry) return 0;
  return (entry.regular?.length || 0) + (entry.proxies?.length || 0);
}

export function hasTimeConflict(entry, startTime, endTime, { ignoreAssignmentId = null } = {}) {
  if (!entry) return false;
  for (const slot of entry.regular || []) {
    if (intervalsOverlap(slot.startTime, slot.endTime, startTime, endTime)) {
      return { type: 'regular', ref: slot };
    }
  }
  for (const a of entry.proxies || []) {
    if (ignoreAssignmentId && a.id === ignoreAssignmentId) continue;
    if (a.status === 'CANCELLED') continue;
    if (intervalsOverlap(a.startTime, a.endTime, startTime, endTime)) {
      return { type: 'proxy', ref: a };
    }
  }
  return false;
}

export function normalizeSubject(s) {
  return String(s || '').trim().toLowerCase();
}

/**
 * One proxy is enough for a class on a date.
 * A class is identified by date + class name + section, so the same class
 * never receives two proxies (even across versions, subjects or periods).
 */
export function classAssignmentKey(item = {}) {
  const norm = (v) => String(v ?? '').trim().toLowerCase();
  return [norm(item.date), norm(item.className), norm(item.section)].join('|');
}

/** True when another active assignment already covers the same class/date. */
export function hasDuplicateActiveClassAssignment(assignments, item, ignoreId = null) {
  const key = classAssignmentKey(item);
  return (assignments || []).some((a) =>
    a.id !== ignoreId && a.status !== 'CANCELLED' && classAssignmentKey(a) === key
  );
}

export function teacherHasSubject(teacher, subject) {
  const target = normalizeSubject(subject);
  if (!target) return false;
  return (teacher.subjects || []).some((s) => normalizeSubject(s) === target);
}

/**
 * Validate a candidate proxy for a slot on a date.
 * Returns { ok, reasons }. This is the single source of truth for hard constraints.
 */
export function validateCandidate({
  candidate,
  slot,
  date,
  absentTeacherIds,
  loadMap,
  maxDailyClasses,
  ignoreAssignmentId = null,
}) {
  const reasons = [];
  if (!candidate) return { ok: false, reasons: ['No candidate provided'] };
  if (!candidate.active) reasons.push('Teacher is inactive');
  if (absentTeacherIds.has(candidate.id)) reasons.push('Teacher is marked absent');
  if (candidate.id === slot.teacherId) reasons.push('Cannot assign the absent teacher');

  const entry = loadMap.get(candidate.id) || { regular: [], proxies: [] };
  const limit = Number.isFinite(candidate.maxDailyClasses) ? candidate.maxDailyClasses : maxDailyClasses;
  const load = totalLoad(entry);
  let effectiveLoad = load;
  if (ignoreAssignmentId && (entry.proxies || []).some((p) => p.id === ignoreAssignmentId)) {
    effectiveLoad = Math.max(0, load - 1);
  }
  if (effectiveLoad >= limit) {
    reasons.push(`Daily limit reached (${effectiveLoad}/${limit})`);
  }

  const conflict = hasTimeConflict(entry, slot.startTime, slot.endTime, { ignoreAssignmentId });
  if (conflict) {
    const ref = conflict.ref;
    const label = conflict.type === 'regular'
      ? `regular class ${ref.className} (${ref.startTime}-${ref.endTime})`
      : `proxy ${ref.className} (${ref.startTime}-${ref.endTime})`;
    reasons.push(`Time conflict with ${label}`);
  }

  return { ok: reasons.length === 0, reasons };
}

/** Throws on invalid manual override. */
export function assertValidManualAssignment(args) {
  const result = validateCandidate(args);
  if (!result.ok) {
    const err = new Error(`Invalid assignment: ${result.reasons.join('; ')}`);
    err.reasons = result.reasons;
    throw err;
  }
  return result;
}
