/**
 * Storage adapter boundary.
 *
 * The UI imports `repository` from here. When Firebase is configured
 * (VITE_FIREBASE_* env vars set), Firestore is used. Otherwise it falls
 * back to browser localStorage. A future Google Sheets/API adapter can
 * implement the same method names without touching pages, the scheduling
 * engine, or the validation rules.
 */
import { isFirebaseConfigured } from '../firebase.js';
import { repository as firebaseRepository } from './firebaseStore.js';
import { readState, updateState, resetState, clone, uid } from './store.js';
import { generateProxyPlan } from '../services/proxyEngine.js';
import {
  buildTeacherDayLoad,
  validateCandidate,
  assertValidManualAssignment,
  teacherHasSubject,
  classAssignmentKey,
  hasDuplicateActiveClassAssignment,
} from '../services/validation.js';

const asArray = (v) => (Array.isArray(v) ? v : []);
const str = (v) => String(v ?? '').trim();
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(',').map(str).filter(Boolean));

function dayNameFromDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()];
}

function normalizeDay(day) {
  if (!day) return day;
  const map = {
    sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', tues: 'Tuesday', wed: 'Wednesday',
    thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', fri: 'Friday', sat: 'Saturday',
  };
  const k = str(day).toLowerCase();
  return map[k] || str(day).charAt(0).toUpperCase() + str(day).slice(1).toLowerCase();
}

function normalizeTeacher(p, fallbackId) {
  return {
    id: p.id || fallbackId,
    name: str(p.name),
    subjects: list(p.subjects),
    active: p.active !== false,
    phone: str(p.phone),
    email: str(p.email),
    position: str(p.position),
    maxDailyClasses: Number.isFinite(p.maxDailyClasses) ? p.maxDailyClasses : null,
  };
}

function normalizeRoutine(p, fallbackId) {
  return {
    id: p.id || fallbackId,
    teacherId: str(p.teacherId),
    day: str(p.day),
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

/* -------------------- Collection adapters -------------------- */

const teachers = {
  async list() { return clone(readState().teachers); },
  async get(id) { return clone(readState().teachers.find((t) => t.id === id) || null); },

  async create(payload) {
    if (!str(payload.name)) throw new Error('Name is required');
    const teacher = normalizeTeacher(payload, uid('t'));
    updateState((draft) => { draft.teachers.push(teacher); });
    return clone(teacher);
  },

  async update(id, patch) {
    let updated = null;
    updateState((draft) => {
      const idx = draft.teachers.findIndex((t) => t.id === id);
      if (idx === -1) return false;
      updated = normalizeTeacher({ ...draft.teachers[idx], ...patch, id }, id);
      draft.teachers[idx] = updated;
    });
    if (!updated) throw new Error('Teacher not found');
    return clone(updated);
  },

  async remove(id) {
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
    if (filters.day) items = items.filter((r) => r.day === filters.day);
    if (filters.version) items = items.filter((r) => r.version === filters.version);
    if (filters.teacherId) items = items.filter((r) => r.teacherId === filters.teacherId);
    return clone(items);
  },
  async get(id) { return clone(readState().routines.find((r) => r.id === id) || null); },

  async create(payload) {
    const slot = normalizeRoutine(payload, uid('r'));
    validateRoutine(slot);
    updateState((draft) => { draft.routines.push(slot); });
    return clone(slot);
  },

  async update(id, patch) {
    let updated = null;
    updateState((draft) => {
      const idx = draft.routines.findIndex((r) => r.id === id);
      if (idx === -1) return false;
      updated = normalizeRoutine({ ...draft.routines[idx], ...patch, id }, id);
      validateRoutine(updated);
      draft.routines[idx] = updated;
    });
    if (!updated) throw new Error('Routine slot not found');
    return clone(updated);
  },

  async remove(id) {
    let removed = false;
    updateState((draft) => {
      const next = draft.routines.filter((r) => r.id !== id);
      removed = next.length !== draft.routines.length;
      if (removed) draft.routines = next;
    });
    return removed;
  },

  async bulkReplace(items) {
    const normalized = asArray(items).map((p, i) => normalizeRoutine(p, p.id || `r_${i + 1}`));
    normalized.forEach(validateRoutine);
    updateState((draft) => { draft.routines = normalized; });
    return { ok: true, count: normalized.length };
  },
};

function validateRoutine(r) {
  for (const key of ['teacherId', 'day', 'version', 'className', 'subject', 'startTime', 'endTime']) {
    if (!str(r[key])) throw new Error(`${key} is required`);
  }
  if (r.startTime >= r.endTime) throw new Error('startTime must be before endTime');
}

const absences = {
  async list(filters = {}) {
    let items = readState().absences;
    if (filters.date) items = items.filter((a) => a.date === filters.date);
    if (filters.teacherId) items = items.filter((a) => a.teacherId === filters.teacherId);
    return clone(items).sort((a, b) => (a.date + a.teacherId).localeCompare(b.date + b.teacherId));
  },

  async set(date, teacherIds, reason = '') {
    if (!date) throw new Error('date is required');
    const saved = [];
    updateState((draft) => {
      draft.absences = draft.absences.filter((a) => a.date !== date);
      const now = new Date().toISOString();
      for (const teacherId of [...new Set(asArray(teacherIds))]) {
        draft.absences.push({ id: uid('a'), date, teacherId, reason, createdAt: now });
      }
      saved.push(...draft.absences.filter((a) => a.date === date));
    });
    return clone(saved);
  },

  async add(date, teacherId, reason = '') {
    const existing = readState().absences.find((a) => a.date === date && a.teacherId === teacherId);
    if (existing) return clone(existing);
    const entry = { id: uid('a'), date, teacherId, reason, createdAt: new Date().toISOString() };
    updateState((draft) => { draft.absences.push(entry); });
    return clone(entry);
  },

  async remove(date, teacherId) {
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

  async createMany(items) {
    const now = new Date().toISOString();
    const created = [];
    updateState((draft) => {
      for (const a of asArray(items)) {
        const entry = {
          ...a,
          id: a.id || uid('as'),
          status: a.status || (a.proxyTeacherId ? 'ASSIGNED' : 'UNASSIGNED'),
          generatedAt: a.generatedAt || now,
          updatedAt: now,
        };
        draft.assignments.push(entry);
        created.push(entry);
      }
    });
    return clone(created);
  },

  /** Validated manual override / approve / cancel. */
  async update(id, patch) {
    const state = readState();
    const existing = state.assignments.find((a) => a.id === id);
    if (!existing) throw new Error('Assignment not found');

    const nextPatch = { ...patch };
    const nextStatus = nextPatch.status || existing.status;
    const nextProxyId = nextPatch.proxyTeacherId !== undefined
      ? nextPatch.proxyTeacherId
      : existing.proxyTeacherId;

    if (nextStatus !== 'CANCELLED' && hasDuplicateActiveClassAssignment(state.assignments, existing, existing.id)) {
      throw new Error('Another active assignment already exists for this class/date');
    }

    if (nextStatus === 'CANCELLED') {
      nextPatch.status = 'CANCELLED';
      return patchRaw(id, nextPatch);
    }

    if (nextProxyId) {
      const teacher = state.teachers.find((t) => t.id === nextProxyId);
      if (!teacher) throw new Error('Proxy teacher not found');
      const slot = state.routines.find((r) => r.id === existing.routineSlotId) || {
        id: existing.routineSlotId,
        teacherId: existing.absentTeacherId,
        day: dayNameFromDate(existing.date),
        startTime: existing.startTime,
        endTime: existing.endTime,
        className: existing.className,
        subject: existing.subject,
      };
      const day = slot.day || dayNameFromDate(existing.date);
      const dayRoutines = state.routines.filter((r) => r.day === day);
      const absentTeacherIds = new Set(state.absences.filter((a) => a.date === existing.date).map((a) => a.teacherId));
      absentTeacherIds.add(existing.absentTeacherId);
      const loadMap = buildTeacherDayLoad({
        date: existing.date,
        routines: dayRoutines,
        assignments: state.assignments,
      });

      assertValidManualAssignment({
        candidate: teacher,
        slot,
        date: existing.date,
        absentTeacherIds,
        loadMap,
        maxDailyClasses: state.settings.maxDailyClasses,
        ignoreAssignmentId: existing.id,
      });

      nextPatch.proxyTeacherName = teacher.name;
      nextPatch.status = nextStatus === 'APPROVED' ? 'APPROVED' : 'ASSIGNED';
    } else {
      nextPatch.proxyTeacherId = null;
      nextPatch.proxyTeacherName = null;
      nextPatch.status = 'UNASSIGNED';
    }
    return patchRaw(id, nextPatch);
  },

  async regenerate(id) {
    const state = readState();
    const existing = state.assignments.find((a) => a.id === id);
    if (!existing) throw new Error('Assignment not found');
    const slot = state.routines.find((r) => r.id === existing.routineSlotId);
    if (!slot) throw new Error('Original routine slot not found');

    const day = dayNameFromDate(existing.date);
    const absentTeacherIds = new Set(state.absences.filter((a) => a.date === existing.date).map((a) => a.teacherId));
    absentTeacherIds.add(existing.absentTeacherId);
    const loadMap = buildTeacherDayLoad({
      date: existing.date,
      routines: state.routines.filter((r) => r.day === day),
      assignments: state.assignments,
    });

    if (hasDuplicateActiveClassAssignment(state.assignments, existing, existing.id)) {
      throw new Error('Another active assignment already exists for this class/date');
    }

    const candidates = [];
    for (const candidate of state.teachers.filter((t) => t.active)) {
      const v = validateCandidate({
        candidate,
        slot,
        date: existing.date,
        absentTeacherIds,
        loadMap,
        maxDailyClasses: state.settings.maxDailyClasses,
        ignoreAssignmentId: existing.id,
      });
      if (!v.ok) continue;
      const entry = loadMap.get(candidate.id) || { regular: [], proxies: [] };
      candidates.push({
        candidate,
        subjectMatch: teacherHasSubject(candidate, slot.subject) ? 1 : 0,
        load: (entry.regular?.length || 0) + (entry.proxies?.filter((p) => p.status !== 'CANCELLED' && p.id !== existing.id).length || 0),
        name: String(candidate.name || '').toLowerCase(),
        id: String(candidate.id),
      });
    }
    candidates.sort((a, b) => (b.subjectMatch - a.subjectMatch) || (a.load - b.load) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const chosen = candidates[0]?.candidate || null;

    return patchRaw(id, {
      proxyTeacherId: chosen ? chosen.id : null,
      proxyTeacherName: chosen ? chosen.name : null,
      status: chosen ? 'ASSIGNED' : 'UNASSIGNED',
      note: chosen ? 'Regenerated' : 'No eligible teacher available (regenerated).',
    });
  },

  async findBySlotDate(routineSlotId, date) {
    return clone(readState().assignments.find(
      (a) => a.routineSlotId === routineSlotId && a.date === date && a.status !== 'CANCELLED'
    ) || null);
  },

  /** Generate a plan and persist only the absence set. */
  async generate(date, absentTeacherIds) {
    if (!date) throw new Error('date is required');
    const priorReason = readState().absences.find((a) => a.date === date)?.reason || '';
    await absences.set(date, absentTeacherIds, priorReason);
    const state = readState();
    const plan = generateProxyPlan({
      date,
      day: normalizeDay(dayNameFromDate(date)),
      teachers: state.teachers,
      routines: state.routines,
      absentTeacherIds: asArray(absentTeacherIds),
      existingAssignments: state.assignments,
      maxDailyClasses: state.settings.maxDailyClasses,
    });
    plan.assignments = plan.assignments.map((a) => ({ ...a, id: a.id || uid('plan') }));
    return clone(plan);
  },

  /** Validate every row with the shared rules, then persist. */
  async save(date, items) {
    if (!date) throw new Error('date is required');
    if (!asArray(items).length) throw new Error('assignments array is required');

    const state = readState();
    const day = dayNameFromDate(date);
    const teachersById = new Map(state.teachers.map((t) => [t.id, t]));
    const routinesById = new Map(state.routines.map((r) => [r.id, r]));
    const absentTeacherIds = new Set(state.absences.filter((a) => a.date === date).map((a) => a.teacherId));
    const loadMap = buildTeacherDayLoad({
      date,
      routines: state.routines.filter((r) => r.day === day),
      assignments: state.assignments,
    });
    const activeForDate = state.assignments.filter((a) => a.date === date && a.status !== 'CANCELLED');
    const usedSlots = new Set(activeForDate.map((a) => a.routineSlotId));
    const usedClassKeys = new Set(activeForDate.map((a) => classAssignmentKey(a)));

    const toCreate = [];
    const errors = [];

    for (const a of asArray(items)) {
      const slot = routinesById.get(a.routineSlotId);
      if (!slot) { errors.push({ routineSlotId: a.routineSlotId, error: 'Routine slot not found' }); continue; }
      if (usedSlots.has(slot.id)) {
        errors.push({ routineSlotId: slot.id, error: 'Assignment already exists for this slot/date' });
        continue;
      }
      usedSlots.add(slot.id);

      if (a.proxyTeacherId) {
        const candidate = teachersById.get(a.proxyTeacherId);
        if (!candidate) { errors.push({ routineSlotId: slot.id, error: `Proxy teacher ${a.proxyTeacherId} not found` }); continue; }
        const v = validateCandidate({
          candidate, slot, date, absentTeacherIds, loadMap,
          maxDailyClasses: state.settings.maxDailyClasses,
        });
        if (!v.ok) { errors.push({ routineSlotId: slot.id, error: 'Validation failed', reasons: v.reasons }); continue; }
        if (!loadMap.has(candidate.id)) loadMap.set(candidate.id, { regular: [], proxies: [] });
        loadMap.get(candidate.id).proxies.push({ ...a, status: a.status || 'ASSIGNED' });
      }

      const hasProxy = Boolean(a.proxyTeacherId);
      toCreate.push({
        date,
        routineSlotId: slot.id,
        absentTeacherId: slot.teacherId,
        absentTeacherName: teachersById.get(slot.teacherId)?.name || a.absentTeacherName || slot.teacherId,
        className: slot.className,
        section: slot.section || '',
        subject: slot.subject,
        periodLabel: slot.periodLabel || '',
        startTime: slot.startTime,
        endTime: slot.endTime,
        version: slot.version || '',
        proxyTeacherId: hasProxy ? a.proxyTeacherId : null,
        proxyTeacherName: hasProxy ? (teachersById.get(a.proxyTeacherId)?.name || a.proxyTeacherName || null) : null,
        status: a.status || (hasProxy ? 'ASSIGNED' : 'UNASSIGNED'),
        note: a.note || '',
      });
    }

    if (errors.length) {
      const err = new Error('Some assignments failed validation');
      err.errors = errors;
      throw err;
    }
    return assignments.createMany(toCreate);
  },

  async removeByDate(date) {
    let count = 0;
    updateState((draft) => {
      const next = draft.assignments.filter((a) => a.date !== date);
      count = draft.assignments.length - next.length;
      draft.assignments = next;
    });
    return count;
  },
};

async function patchRaw(id, patch) {
  let updated = null;
  updateState((draft) => {
    const idx = draft.assignments.findIndex((a) => a.id === id);
    if (idx === -1) return false;
    updated = { ...draft.assignments[idx], ...patch, id: draft.assignments[idx].id, updatedAt: new Date().toISOString() };
    draft.assignments[idx] = updated;
  });
  if (!updated) throw new Error('Assignment not found');
  return clone(updated);
}

const dashboard = {
  async daily(date) {
    const state = readState();
    const target = date || new Date().toISOString().slice(0, 10);
    const currentAbsences = state.absences.filter((a) => a.date === target);
    const currentAssignments = state.assignments.filter((a) => a.date === target);
    const byStatus = {};
    for (const a of currentAssignments) byStatus[a.status] = (byStatus[a.status] || 0) + 1;

    const load = new Map();
    for (const r of state.routines) {
      if (!load.has(r.teacherId)) load.set(r.teacherId, { regular: 0, proxy: 0 });
      load.get(r.teacherId).regular += 1;
    }
    for (const a of currentAssignments) {
      if (!a.proxyTeacherId || a.status === 'CANCELLED') continue;
      if (!load.has(a.proxyTeacherId)) load.set(a.proxyTeacherId, { regular: 0, proxy: 0 });
      load.get(a.proxyTeacherId).proxy += 1;
    }
    const tmap = new Map(state.teachers.map((t) => [t.id, t]));
    const busiest = [...load.entries()]
      .map(([teacherId, v]) => ({
        teacherId,
        name: tmap.get(teacherId)?.name || teacherId,
        total: v.regular + v.proxy,
        regular: v.regular,
        proxy: v.proxy,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    return {
      date: target,
      totalTeachers: state.teachers.length,
      activeTeachers: state.teachers.filter((t) => t.active).length,
      absentTeachers: currentAbsences.length,
      routines: state.routines.length,
      assignments: currentAssignments.length,
      byStatus,
      busiest,
      recentAbsences: currentAbsences.map((a) => ({ ...a, teacherName: tmap.get(a.teacherId)?.name || a.teacherId })),
    };
  },
};

export const repository = isFirebaseConfigured()
  ? firebaseRepository
  : {
    health: async () => ({ ok: true, storageMode: 'localStorage' }),
    reset: async () => { resetState(); return { ok: true }; },
    teachers,
    routines,
    absences,
    assignments,
    dashboard,
  };

export default repository;
