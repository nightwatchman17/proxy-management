/**
 * Storage adapter boundary.
 *
 * The UI imports `repository` from here. When Firebase is configured
 * (VITE_FIREBASE_* env vars set), Firestore is used. Otherwise it falls
 * back to browser localStorage. Both adapters share pure domain helpers in
 * `services/domain.js` so proxy counts, validation, and migrations behave identically.
 */
import { isFirebaseConfigured } from '../firebase.js';
import { repository as firebaseRepository } from './firebaseStore.js';
import { readState, updateState, resetState, clone } from './store.js';
import { assertWriteAllowed } from '../auth/roles.js';
import { todayLocalISO, isValidDateString } from '../utils/format.js';
import { generateProxyPlan } from '../services/proxyEngine.js';
import { buildTeacherDayLoad, validateCandidate, hasDuplicateActiveClassAssignment } from '../services/validation.js';
import {
  asArray,
  str,
  uid,
  dayNameFromDate,
  normalizeDay,
  normalizeTeacher,
  normalizeRoutine,
  validateRoutine,
  prepareTeacherRoutineWrite,
  isValidTimeInterval,
  assertUniqueEmpId,
  computeTeacherStats,
  planSaveAssignments,
  recommendProxyForRow,
  resolveAssignmentSlot,
  buildDailyDashboard,
  normalizeAbsenceType,
  computeSummaryStats,
} from '../services/domain.js';

const maxLimit = (state) => (Number.isFinite(state.settings?.maxDailyClasses) ? state.settings.maxDailyClasses : 5);

function patchAssignmentRaw(id, patch) {
  assertWriteAllowed();
  let updated = null;
  updateState((draft) => {
    const idx = draft.assignments.findIndex((a) => a.id === id);
    if (idx === -1) return false;
    const { _meta, ...cleanPatch } = patch;
    updated = { ...draft.assignments[idx], ...cleanPatch, id, updatedAt: new Date().toISOString() };
    draft.assignments[idx] = updated;
  });
  if (!updated) throw new Error('Assignment not found');
  return clone(updated);
}

/** Raw insert used ONLY after planSaveAssignments validation (or internal persist). Never re-validates. */
function persistMany(rows) {
  assertWriteAllowed();
  const now = new Date().toISOString();
  const entries = asArray(rows).map((a) => {
    const { _meta, id: _dropId, ...rest } = a;
    const hasProxy = Boolean(rest.proxyTeacherId);
    return {
      ...rest,
      id: uid('as'),
      proxyTeacherId: hasProxy ? rest.proxyTeacherId : null,
      proxyTeacherName: hasProxy ? (rest.proxyTeacherName || null) : null,
      status: ['ASSIGNED', 'APPROVED', 'UNASSIGNED'].includes(rest.status)
        ? rest.status
        : (hasProxy ? 'ASSIGNED' : 'UNASSIGNED'),
      generatedAt: rest.generatedAt || now,
      updatedAt: now,
    };
  });
  if (entries.length) {
    updateState((draft) => {
      draft.assignments.push(...entries);
    });
  }
  return clone(entries);
}

function teacherStatsFromState(state, date) {
  const target = str(date) || new Date().toISOString().slice(0, 10);
  return computeTeacherStats({
    teachers: state.teachers,
    routines: state.routines,
    assignments: state.assignments,
    absences: state.absences,
    date: target,
    maxDailyClasses: maxLimit(state),
  });
}

const teachers = {
  async list() { return clone(readState().teachers); },
  async get(id) { return clone(readState().teachers.find((t) => t.id === id) || null); },
  async withStats(date) { return clone(teacherStatsFromState(readState(), date)); },
  async listWithStats(date) { return this.withStats(date); },

  async create(payload) {
    assertWriteAllowed();
    if (!str(payload?.name)) throw new Error('Name is required');
    const teacher = normalizeTeacher(payload, uid('t'));
    updateState((draft) => {
      assertUniqueEmpId(draft.teachers, teacher.empId, teacher.id);
      draft.teachers.push(teacher);
    });
    return clone(teacher);
  },

  async update(id, patch) {
    assertWriteAllowed();
    let updated = null;
    updateState((draft) => {
      const idx = draft.teachers.findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('Teacher not found');
      const candidate = normalizeTeacher({ ...draft.teachers[idx], ...patch, id }, id);
      if (!candidate.name) throw new Error('Name is required');
      assertUniqueEmpId(draft.teachers, candidate.empId, id);
      updated = candidate;
      draft.teachers[idx] = candidate;
    });
    return clone(updated);
  },

  async remove(id) {
    assertWriteAllowed();
    let removed = false;
    updateState((draft) => {
      const next = draft.teachers.filter((t) => t.id !== id);
      removed = next.length !== draft.teachers.length;
      if (removed) draft.teachers = next;
    });
    return removed;
  },
};

const routines = {
  async list(filters = {}) {
    let items = readState().routines;
    if (filters.day) {
      const day = normalizeDay(filters.day);
      items = items.filter((r) => r.day === day);
    }
    if (filters.version) items = items.filter((r) => r.version === filters.version);
    if (filters.teacherId) items = items.filter((r) => r.teacherId === filters.teacherId);
    return clone(items);
  },
  async get(id) { return clone(readState().routines.find((r) => r.id === id) || null); },

  async create(payload) {
    assertWriteAllowed();
    const state = readState();
    const teacher = state.teachers.find((t) => t.id === payload.teacherId);
    if (!teacher) throw new Error('Please select a valid teacher');
    const slot = normalizeRoutine(
      { ...payload, teacherName: str(payload.teacherName) || teacher.name },
      uid('r')
    );
    validateRoutine(slot);
    updateState((draft) => { draft.routines.push(slot); });
    return clone(slot);
  },

  async update(id, patch) {
    assertWriteAllowed();
    let updated = null;
    updateState((draft) => {
      const idx = draft.routines.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error('Routine slot not found');
      const merged = { ...draft.routines[idx], ...patch, id };
      const teacher = draft.teachers.find((t) => t.id === merged.teacherId);
      if (!teacher) throw new Error('Please select a valid teacher');
      if (patch.teacherId && patch.teacherName === undefined) merged.teacherName = teacher.name;
      const slot = normalizeRoutine(merged, id);
      validateRoutine(slot);
      updated = slot;
      draft.routines[idx] = slot;
    });
    return clone(updated);
  },

  /**
   * Atomically apply updates/creates/deletions scoped to ONE teacher's routine.
   * - Existing IDs in `upserts` must already belong to `teacherId` (IDs kept as-is).
   * - New slots (`id` empty/null) receive fresh `r_*` IDs.
   * - `deleteIds` must belong to `teacherId`.
   * If anything fails validation, `updateState` throws before writeState -> nothing saved.
   */
  async applyTeacherChanges(payload = {}) {
    assertWriteAllowed();
    let resultPlan = null;
    updateState((draft) => {
      resultPlan = prepareTeacherRoutineWrite({
        teacherId: payload?.teacherId,
        upserts: payload?.upserts || [],
        deleteIds: payload?.deleteIds || [],
        currentRoutines: draft.routines,
        teachers: draft.teachers,
        idFactory: () => uid('r'),
      });
      const delSet = new Set(resultPlan.deleteIds);
      const upsertById = new Map(resultPlan.upserts.map((s) => [s.id, s]));
      const next = draft.routines
        .filter((r) => !delSet.has(r.id))
        .map((r) => upsertById.get(r.id) || r);
      for (const id of resultPlan.newIds) next.push(upsertById.get(id));
      draft.routines = next;
    });
    const teacherRoutines = clone(readState().routines.filter((r) => r.teacherId === resultPlan.teacherId));
    return {
      ok: true,
      teacherId: resultPlan.teacherId,
      created: resultPlan.newIds.length,
      updated: resultPlan.updateIds.length,
      deleted: resultPlan.deleteIds.length,
      teacherRoutines,
    };
  },

  async remove(id) {
    assertWriteAllowed();
    let removed = false;
    updateState((draft) => {
      const next = draft.routines.filter((r) => r.id !== id);
      removed = next.length !== draft.routines.length;
      if (removed) draft.routines = next;
    });
    return removed;
  },

  async bulkReplace(items) {
    assertWriteAllowed();
    const normalized = asArray(items).map((p, i) => normalizeRoutine(p, p.id || `r_${i + 1}`));
    normalized.forEach(validateRoutine);
    updateState((draft) => { draft.routines = normalized; });
    return { ok: true, count: normalized.length };
  },
};

const absences = {
  async list(filters = {}) {
    let items = readState().absences;
    if (filters.date) items = items.filter((a) => a.date === filters.date);
    if (filters.teacherId) items = items.filter((a) => a.teacherId === filters.teacherId);
    return clone(items).sort((a, b) => (a.date + a.teacherId).localeCompare(b.date + b.teacherId));
  },

  /**
   * Reconcile the absence set for `date`:
   * - keeps still-absent teachers' docs (and their reasons when `reason === undefined`)
   * - deletes deselected absences
   * - creates newly selected absences
   */
  async set(date, entries, reason = undefined) {
    assertWriteAllowed();
    if (!date) throw new Error('date is required');
    const idList = [...new Set(asArray(entries).map((e) => (typeof e === 'string' ? e : str(e && e.teacherId))).filter(Boolean))];
    const idSet = new Set(idList);
    const typeMap = new Map();
    const reasonMap = new Map();
    for (const e of asArray(entries)) {
      if (typeof e === 'string') {
        typeMap.set(e, 'Absent');
        if (reason !== undefined) reasonMap.set(e, str(reason));
      } else if (e && e.teacherId) {
        typeMap.set(str(e.teacherId), normalizeAbsenceType(e.type));
        if (e.reason !== undefined && e.reason !== null && str(e.reason) !== '') reasonMap.set(str(e.teacherId), str(e.reason));
      }
    }
    let saved = [];
    updateState((draft) => {
      const existingForDate = draft.absences.filter((a) => a.date === date);
      const now = new Date().toISOString();
      const nextForDate = [];
      for (const a of existingForDate) {
        if (!idSet.has(a.teacherId)) continue;
        nextForDate.push({
          ...a,
          type: typeMap.has(a.teacherId) ? typeMap.get(a.teacherId) : normalizeAbsenceType(a.type),
          reason: reasonMap.has(a.teacherId) ? reasonMap.get(a.teacherId) : str(a.reason),
        });
      }
      const keptIds = new Set(nextForDate.map((a) => a.teacherId));
      for (const teacherId of idList) {
        if (keptIds.has(teacherId)) continue;
        nextForDate.push({
          id: uid('a'), date, teacherId,
          type: typeMap.get(teacherId) || 'Absent',
          reason: reasonMap.has(teacherId) ? reasonMap.get(teacherId) : '',
          createdAt: now,
        });
      }
      draft.absences = [...draft.absences.filter((a) => a.date !== date), ...nextForDate];
      saved = nextForDate;
    });
    return clone(saved);
  },

  async add(date, teacherId, reason = '', type = 'Absent') {
    assertWriteAllowed();
    const existing = readState().absences.find((a) => a.date === date && a.teacherId === teacherId);
    if (existing) return clone(existing);
    const entry = { id: uid('a'), date, teacherId: str(teacherId), type: normalizeAbsenceType(type), reason: reason === undefined ? '' : str(reason), createdAt: new Date().toISOString() };
    updateState((draft) => { draft.absences.push(entry); });
    return clone(entry);
  },

  async remove(date, teacherId) {
    assertWriteAllowed();
    let removed = false;
    updateState((draft) => {
      const next = draft.absences.filter((a) => !(a.date === date && a.teacherId === teacherId));
      removed = next.length !== draft.absences.length;
      if (removed) draft.absences = next;
    });
    return removed;
  },
};

const assignments = {
  async list(filters = {}) {
    let items = readState().assignments;
    if (filters.date) items = items.filter((a) => a.date === filters.date);
    if (filters.status) items = items.filter((a) => a.status === filters.status);
    if (filters.teacherId) {
      items = items.filter((a) => a.proxyTeacherId === filters.teacherId || a.absentTeacherId === filters.teacherId);
    }
    return clone(items).sort((a, b) => {
      const d = String(a.date).localeCompare(String(b.date));
      return d || String(a.startTime || '').localeCompare(String(b.startTime || ''));
    });
  },
  async get(id) { return clone(readState().assignments.find((a) => a.id === id) || null); },

  /** Validated batch create across one or more dates (atomic on any error). */
  async createMany(items) {
    assertWriteAllowed();
    const rows = asArray(items);
    if (rows.some((a) => !str(a?.date))) throw new Error('date is required for every assignment');
    if (!rows.length) return [];
    const state = readState();
    const byDate = new Map();
    for (const a of rows) {
      if (!byDate.has(a.date)) byDate.set(a.date, []);
      byDate.get(a.date).push(a);
    }
    const toCreate = [];
    const errors = [];
    for (const [date, group] of byDate.entries()) {
      const plan = planSaveAssignments({
        date,
        items: group,
        teachers: state.teachers,
        routines: state.routines,
        absences: state.absences,
        assignments: state.assignments,
        maxDailyClasses: maxLimit(state),
      });
      toCreate.push(...plan.toCreate);
      errors.push(...plan.errors);
    }
    if (errors.length) {
      const err = new Error('Some assignments failed validation');
      err.errors = errors;
      throw err;
    }
    return persistMany(toCreate);
  },

  /** Validated manual override / approve / cancel. Patches the same record id in place. */
  async update(id, patch = {}) {
    assertWriteAllowed();
    const state = readState();
    const existing = state.assignments.find((a) => a.id === id);
    if (!existing) throw new Error('Assignment not found');

    const merged = { ...existing, ...patch, id, date: existing.date };
    if (existing.status === 'CANCELLED' && patch.status === undefined && patch.proxyTeacherId !== undefined) {
      merged.status = patch.proxyTeacherId ? 'ASSIGNED' : 'UNASSIGNED';
    }
    const nextStatus = merged.status || existing.status;
    const nextProxyId = merged.proxyTeacherId;

    if (nextStatus !== 'CANCELLED' && hasDuplicateActiveClassAssignment(state.assignments, merged, id)) {
      throw new Error(`Class ${merged.className} already has another active assignment on ${existing.date}`);
    }

    if (nextStatus === 'CANCELLED') {
      return patchAssignmentRaw(id, { status: 'CANCELLED' });
    }

    const needsProxyValidation = Boolean(nextProxyId) && (
      (patch.proxyTeacherId !== undefined && patch.proxyTeacherId !== existing.proxyTeacherId)
      || patch.startTime !== undefined
      || patch.endTime !== undefined
      || patch.subject !== undefined
      || existing.status === 'CANCELLED'
    );

    if (needsProxyValidation) {
      const teacher = state.teachers.find((t) => t.id === nextProxyId);
      if (!teacher) throw new Error('Proxy teacher not found');
      if (!isValidTimeInterval(merged.startTime, merged.endTime)) {
        throw new Error(`Invalid time interval ${merged.startTime}-${merged.endTime}`);
      }
      const slot = resolveAssignmentSlot(merged, state.routines, existing.date);
      const absentTeacherIds = new Set(state.absences.filter((a) => a.date === existing.date).map((a) => a.teacherId));
      absentTeacherIds.add(existing.absentTeacherId);
      const loadMap = buildTeacherDayLoad({
        date: existing.date,
        routines: state.routines.filter((r) => r.day === slot.day),
        assignments: state.assignments,
      });
      const v = validateCandidate({
        candidate: teacher,
        slot,
        date: existing.date,
        absentTeacherIds,
        loadMap,
        maxDailyClasses: maxLimit(state),
        ignoreAssignmentId: id,
      });
      if (!v.ok) {
        const err = new Error(`Cannot assign ${teacher.name}: ${v.reasons.join('; ')}`);
        err.reasons = v.reasons;
        throw err;
      }
    }

    if (nextProxyId) {
      const teacher = state.teachers.find((t) => t.id === nextProxyId);
      if (!teacher) throw new Error('Proxy teacher not found');
      const nextPatch = {
        proxyTeacherId: teacher.id,
        proxyTeacherName: teacher.name,
        status: nextStatus === 'APPROVED' ? 'APPROVED' : 'ASSIGNED',
      };
      if (patch.startTime !== undefined) nextPatch.startTime = str(merged.startTime);
      if (patch.endTime !== undefined) nextPatch.endTime = str(merged.endTime);
      if (patch.subject !== undefined) nextPatch.subject = str(merged.subject);
      if (patch.note !== undefined) nextPatch.note = str(patch.note);
      return patchAssignmentRaw(id, nextPatch);
    }

    const nextPatch = {
      proxyTeacherId: null,
      proxyTeacherName: null,
      status: 'UNASSIGNED',
    };
    if (patch.note !== undefined) nextPatch.note = str(patch.note);
    return patchAssignmentRaw(id, nextPatch);
  },

  /** Re-picks the best proxy for an existing assignment in place (no new row, no self-conflict). */
  async regenerate(id) {
    assertWriteAllowed();
    const state = readState();
    const existing = state.assignments.find((a) => a.id === id);
    if (!existing) throw new Error('Assignment not found');
    if (hasDuplicateActiveClassAssignment(state.assignments, { ...existing, date: existing.date }, id)) {
      throw new Error(`Class ${existing.className} already has another active assignment on ${existing.date}`);
    }
    const slot = resolveAssignmentSlot(existing, state.routines, existing.date);
    const chosen = recommendProxyForRow({
      date: existing.date,
      slot,
      teachers: state.teachers,
      routines: state.routines,
      assignments: state.assignments,
      absences: state.absences,
      maxDailyClasses: maxLimit(state),
      ignoreAssignmentId: id,
    });
    return patchAssignmentRaw(id, {
      proxyTeacherId: chosen ? chosen.id : null,
      proxyTeacherName: chosen ? chosen.name : null,
      status: chosen ? 'ASSIGNED' : 'UNASSIGNED',
      note: chosen ? 'Regenerated' : 'No eligible teacher available (regenerated).',
    });
  },

  /** Re-picks a proxy for an unsaved staged row, respecting other staged rows' proxies and time slots. */
  async previewRow(date, row, stagedRows = []) {
    const state = readState();
    const slot = resolveAssignmentSlot(row, state.routines, date);
    if (!isValidTimeInterval(slot.startTime, slot.endTime)) {
      throw new Error(`Invalid row time interval ${slot.startTime}-${slot.endTime}`);
    }
    const chosen = recommendProxyForRow({
      date,
      slot,
      teachers: state.teachers,
      routines: state.routines,
      assignments: state.assignments,
      absences: state.absences,
      maxDailyClasses: maxLimit(state),
      stagedRows,
      currentStagedId: row.id || null,
    });
    const { _meta, ...restRow } = row;
    const id = str(row.id).startsWith('plan_') ? row.id : uid('plan');
    return clone({
      ...restRow,
      id,
      date,
      proxyTeacherId: chosen ? chosen.id : null,
      proxyTeacherName: chosen ? chosen.name : null,
      status: chosen ? 'ASSIGNED' : 'UNASSIGNED',
      note: chosen ? '' : 'No eligible teacher available (constraints: absence/limit/time/active).',
    });
  },

  async findBySlotDate(routineSlotId, date) {
    return clone(readState().assignments.find(
      (a) => a.routineSlotId === routineSlotId && a.date === date && a.status !== 'CANCELLED'
    ) || null);
  },

  /** Sync absences (preserving per-teacher reasons) and return a fresh unsaved plan with plan_* ids. */
  async generate(date, absentTeacherIds) {
    assertWriteAllowed();
    if (!date) throw new Error('date is required');
    await absences.set(date, asArray(absentTeacherIds), undefined);
    const state = readState();
    const plan = generateProxyPlan({
      date,
      day: dayNameFromDate(date),
      teachers: state.teachers,
      routines: state.routines,
      absentTeacherIds: asArray(absentTeacherIds),
      existingAssignments: state.assignments,
      maxDailyClasses: maxLimit(state),
    });
    plan.assignments = plan.assignments.map((a) => ({ ...a, id: uid('plan') }));
    return clone(plan);
  },

  /** Validate every row atomically with shared rules, then persist with fresh as_* ids. */
  async save(date, items) {
    assertWriteAllowed();
    if (!date) throw new Error('date is required');
    if (!asArray(items).length) throw new Error('assignments array is required');
    const state = readState();
    const plan = planSaveAssignments({
      date,
      items,
      teachers: state.teachers,
      routines: state.routines,
      absences: state.absences,
      assignments: state.assignments,
      maxDailyClasses: maxLimit(state),
    });
    if (plan.errors.length) {
      const err = new Error(`Cannot save — ${plan.errors.length} row(s) have conflicts. Nothing was saved. Review the conflicts listed below.`);
      err.errors = plan.errors;
      throw err;
    }
    return persistMany(plan.toCreate);
  },

  async removeByDate(date) {
    assertWriteAllowed();
    let count = 0;
    updateState((draft) => {
      const next = draft.assignments.filter((a) => a.date !== date);
      count = draft.assignments.length - next.length;
      draft.assignments = next;
    });
    return count;
  },
};

const dashboard = {
  async daily(date) {
    const state = readState();
    return clone(buildDailyDashboard({
      teachers: state.teachers,
      routines: state.routines,
      assignments: state.assignments,
      absences: state.absences,
      maxDailyClasses: maxLimit(state),
      date,
    }));
  },
};

const settings = {
  async getCurrentDate() {
    const state = readState();
    const d = str(state.settings?.currentDate);
    return isValidDateString(d) ? d : todayLocalISO();
  },
  async setCurrentDate(date) {
    assertWriteAllowed();
    const d = str(date);
    if (!isValidDateString(d)) return;
    updateState((draft) => {
      draft.settings = { ...(draft.settings || {}), currentDate: d };
    });
  },
};

export const repository = isFirebaseConfigured()
  ? firebaseRepository
  : {
    health: async () => ({ ok: true, storageMode: 'localStorage' }),
    reset: async () => { assertWriteAllowed(); resetState(); return { ok: true }; },
    teachers,
    routines,
    absences,
    assignments,
    dashboard,
    settings,
  };

export default repository;
