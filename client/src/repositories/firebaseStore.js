import {
  collection,
  doc,
  getDocs,
  addDoc,
  setDoc,
  deleteDoc,
  query,
  where,
  getDoc,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured, firebaseConfig } from '../firebase.js';
import {
  buildTeacherDayLoad,
  validateCandidate,
  assertValidManualAssignment,
  teacherHasSubject,
  classAssignmentKey,
  hasDuplicateActiveClassAssignment,
} from '../services/validation.js';
import { generateProxyPlan } from '../services/proxyEngine.js';

const COLLECTIONS = {
  teachers: 'teachers',
  routines: 'routines',
  absences: 'absences',
  assignments: 'assignments',
  settings: 'settings',
};

const asArray = (v) => (Array.isArray(v) ? v : []);
const str = (v) => String(v ?? '').trim();
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(',').map(str).filter(Boolean));
const uid = (prefix = 'id') => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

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

function validateRoutine(r) {
  for (const key of ['teacherId', 'day', 'version', 'className', 'subject', 'startTime', 'endTime']) {
    if (!str(r[key])) throw new Error(`${key} is required`);
  }
  if (r.startTime >= r.endTime) throw new Error('startTime must be before endTime');
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

async function requireFirebase() {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Firebase is not configured. Set VITE_FIREBASE_* env vars and restart.');
  }
}

async function fetchCollection(name) {
  await requireFirebase();
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function writeDoc(name, id, data) {
  await requireFirebase();
  const clean = { ...data };
  if (clean.id) delete clean.id;
  await setDoc(doc(db, name, id), clean, { merge: true });
  return { id, ...clean };
}

async function addDocWithId(name, id, data) {
  await requireFirebase();
  const clean = { ...data };
  if (clean.id) delete clean.id;
  await setDoc(doc(db, name, id), clean);
  return { id, ...clean };
}

async function removeDoc(name, id) {
  await requireFirebase();
  await deleteDoc(doc(db, name, id));
}

function serializable(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  return value;
}

function cleanForFirestore(data) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    out[k] = serializable(v);
  }
  return out;
}

/* -------------------- Teachers -------------------- */

const teachers = {
  async list() {
    const items = await fetchCollection(COLLECTIONS.teachers);
    return clone(items);
  },
  async get(id) {
    await requireFirebase();
    const snap = await getDoc(doc(db, COLLECTIONS.teachers, id));
    if (!snap.exists()) return null;
    return clone({ id: snap.id, ...snap.data() });
  },
  async create(payload) {
    if (!str(payload.name)) throw new Error('Name is required');
    const teacher = normalizeTeacher(payload, uid('t'));
    await addDocWithId(COLLECTIONS.teachers, teacher.id, cleanForFirestore(teacher));
    return clone(teacher);
  },
  async update(id, patch) {
    const existing = await this.get(id);
    if (!existing) throw new Error('Teacher not found');
    const updated = normalizeTeacher({ ...existing, ...patch, id }, id);
    await writeDoc(COLLECTIONS.teachers, id, cleanForFirestore(updated));
    return clone(updated);
  },
  async remove(id) {
    const existing = await this.get(id);
    if (!existing) return false;
    await removeDoc(COLLECTIONS.teachers, id);
    return true;
  },
};

/* -------------------- Routines -------------------- */

const routines = {
  async list(filters = {}) {
    const items = await fetchCollection(COLLECTIONS.routines);
    let filtered = items;
    if (filters.day) filtered = filtered.filter((r) => r.day === filters.day);
    if (filters.version) filtered = filtered.filter((r) => r.version === filters.version);
    if (filters.teacherId) filtered = filtered.filter((r) => r.teacherId === filters.teacherId);
    return clone(filtered);
  },
  async get(id) {
    await requireFirebase();
    const snap = await getDoc(doc(db, COLLECTIONS.routines, id));
    if (!snap.exists()) return null;
    return clone({ id: snap.id, ...snap.data() });
  },
  async create(payload) {
    const slot = normalizeRoutine(payload, uid('r'));
    validateRoutine(slot);
    await addDocWithId(COLLECTIONS.routines, slot.id, cleanForFirestore(slot));
    return clone(slot);
  },
  async update(id, patch) {
    const existing = await this.get(id);
    if (!existing) throw new Error('Routine slot not found');
    const updated = normalizeRoutine({ ...existing, ...patch, id }, id);
    validateRoutine(updated);
    await writeDoc(COLLECTIONS.routines, id, cleanForFirestore(updated));
    return clone(updated);
  },
  async remove(id) {
    const existing = await this.get(id);
    if (!existing) return false;
    await removeDoc(COLLECTIONS.routines, id);
    return true;
  },
  async bulkReplace(items) {
    const normalized = asArray(items).map((p, i) => normalizeRoutine(p, p.id || `r_${i + 1}`));
    normalized.forEach(validateRoutine);
    await requireFirebase();
    const batch = writeBatch(db);
    const existing = await fetchCollection(COLLECTIONS.routines);
    for (const r of existing) batch.delete(doc(db, COLLECTIONS.routines, r.id));
    for (const r of normalized) batch.set(doc(db, COLLECTIONS.routines, r.id), cleanForFirestore(r));
    await batch.commit();
    return { ok: true, count: normalized.length };
  },
};

/* -------------------- Absences -------------------- */

const absences = {
  async list(filters = {}) {
    const items = await fetchCollection(COLLECTIONS.absences);
    let filtered = items;
    if (filters.date) filtered = filtered.filter((a) => a.date === filters.date);
    if (filters.teacherId) filtered = filtered.filter((a) => a.teacherId === filters.teacherId);
    return clone(filtered).sort((a, b) => (a.date + a.teacherId).localeCompare(b.date + a.teacherId));
  },
  async set(date, teacherIds, reason = '') {
    if (!date) throw new Error('date is required');
    await requireFirebase();
    const batch = writeBatch(db);
    const existing = await fetchCollection(COLLECTIONS.absences);
    for (const a of existing) {
      if (a.date === date) batch.delete(doc(db, COLLECTIONS.absences, a.id));
    }
    const now = new Date().toISOString();
    const saved = [];
    for (const teacherId of [...new Set(asArray(teacherIds))]) {
      const id = uid('a');
      const entry = { id, date, teacherId, reason, createdAt: now };
      batch.set(doc(db, COLLECTIONS.absences, id), cleanForFirestore(entry));
      saved.push(entry);
    }
    await batch.commit();
    return clone(saved);
  },
  async add(date, teacherId, reason = '') {
    const existing = (await this.list({ date })).find((a) => a.teacherId === teacherId);
    if (existing) return clone(existing);
    const entry = { id: uid('a'), date, teacherId, reason, createdAt: new Date().toISOString() };
    await addDocWithId(COLLECTIONS.absences, entry.id, cleanForFirestore(entry));
    return clone(entry);
  },
  async remove(date, teacherId) {
    const items = await this.list({ date, teacherId });
    let removed = false;
    for (const a of items) {
      await removeDoc(COLLECTIONS.absences, a.id);
      removed = true;
    }
    return removed;
  },
};

/* -------------------- Assignments -------------------- */

const assignments = {
  async list(filters = {}) {
    const items = await fetchCollection(COLLECTIONS.assignments);
    let filtered = items;
    if (filters.date) filtered = filtered.filter((a) => a.date === filters.date);
    if (filters.status) filtered = filtered.filter((a) => a.status === filters.status);
    if (filters.teacherId) {
      filtered = filtered.filter((a) => a.proxyTeacherId === filters.teacherId || a.absentTeacherId === filters.teacherId);
    }
    return clone(filtered).sort((a, b) => {
      const d = String(a.date).localeCompare(String(b.date));
      return d || String(a.startTime || '').localeCompare(String(b.startTime || ''));
    });
  },
  async get(id) {
    await requireFirebase();
    const snap = await getDoc(doc(db, COLLECTIONS.assignments, id));
    if (!snap.exists()) return null;
    return clone({ id: snap.id, ...snap.data() });
  },
  async createMany(items) {
    const now = new Date().toISOString();
    await requireFirebase();
    const batch = writeBatch(db);
    const created = [];
    for (const a of asArray(items)) {
      const id = a.id || uid('as');
      const entry = {
        ...a,
        id,
        status: a.status || (a.proxyTeacherId ? 'ASSIGNED' : 'UNASSIGNED'),
        generatedAt: a.generatedAt || now,
        updatedAt: now,
      };
      batch.set(doc(db, COLLECTIONS.assignments, id), cleanForFirestore(entry));
      created.push(entry);
    }
    await batch.commit();
    return clone(created);
  },
  async update(id, patch) {
    const state = await this._loadState();
    const existing = state.assignments.find((a) => a.id === id);
    if (!existing) throw new Error('Assignment not found');

    const nextPatch = { ...patch };
    const nextStatus = nextPatch.status || existing.status;
    const nextProxyId = nextPatch.proxyTeacherId !== undefined ? nextPatch.proxyTeacherId : existing.proxyTeacherId;

    if (nextStatus !== 'CANCELLED' && hasDuplicateActiveClassAssignment(state.assignments, existing, existing.id)) {
      throw new Error('Another active assignment already exists for this class/date');
    }

    if (nextStatus === 'CANCELLED') {
      nextPatch.status = 'CANCELLED';
      return this._patchRaw(id, nextPatch);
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
    return this._patchRaw(id, nextPatch);
  },
  async regenerate(id) {
    const state = await this._loadState();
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

    return this._patchRaw(id, {
      proxyTeacherId: chosen ? chosen.id : null,
      proxyTeacherName: chosen ? chosen.name : null,
      status: chosen ? 'ASSIGNED' : 'UNASSIGNED',
      note: chosen ? 'Regenerated' : 'No eligible teacher available (regenerated).',
    });
  },
  async findBySlotDate(routineSlotId, date) {
    const items = await this.list({ date });
    return clone(items.find((a) => a.routineSlotId === routineSlotId && a.status !== 'CANCELLED') || null);
  },
  async generate(date, absentTeacherIds) {
    if (!date) throw new Error('date is required');
    const state = await this._loadState();
    const priorReason = state.absences.find((a) => a.date === date)?.reason || '';
    await absences.set(date, asArray(absentTeacherIds), priorReason);
    const refreshed = await this._loadState();
    const plan = generateProxyPlan({
      date,
      day: state._normalizeDay(dayNameFromDate(date)),
      teachers: refreshed.teachers,
      routines: refreshed.routines,
      absentTeacherIds: asArray(absentTeacherIds),
      existingAssignments: refreshed.assignments,
      maxDailyClasses: refreshed.settings.maxDailyClasses,
    });
    plan.assignments = plan.assignments.map((a) => ({ ...a, id: a.id || uid('plan') }));
    return clone(plan);
  },
  async save(date, items) {
    if (!date) throw new Error('date is required');
    if (!asArray(items).length) throw new Error('assignments array is required');

    const state = await this._loadState();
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
    return this.createMany(toCreate);
  },
  async removeByDate(date) {
    const items = await this.list({ date });
    let count = 0;
    for (const a of items) {
      await removeDoc(COLLECTIONS.assignments, a.id);
      count += 1;
    }
    return count;
  },

  /* Internal helpers */

  async _loadState() {
    const [teachers, routines, absences, assignments] = await Promise.all([
      teachers.list(),
      routines.list(),
      absences.list(),
      this.list(),
    ]);
    const settingsDoc = await this._getSettings();
    const settings = settingsDoc || { maxDailyClasses: 5 };
    return {
      teachers,
      routines,
      absences,
      assignments,
      settings,
      _normalizeDay: normalizeDay,
    };
  },

  async _getSettings() {
    await requireFirebase();
    const snap = await getDoc(doc(db, COLLECTIONS.settings, 'config'));
    if (!snap.exists()) return null;
    return snap.data();
  },

  async _patchRaw(id, patch) {
    const existing = await this.get(id);
    if (!existing) throw new Error('Assignment not found');
    const updated = { ...existing, ...patch, id, updatedAt: new Date().toISOString() };
    await writeDoc(COLLECTIONS.assignments, id, cleanForFirestore(updated));
    return clone(updated);
  },
};

function normalizeDay(day) {
  if (!day) return day;
  const map = {
    sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', tues: 'Tuesday', wed: 'Wednesday',
    thu: 'Thursday', thur: 'Thursday', thurs: 'Thursday', fri: 'Friday', sat: 'Saturday',
  };
  const k = str(day).toLowerCase();
  return map[k] || str(day).charAt(0).toUpperCase() + str(day).slice(1).toLowerCase();
}

function dayNameFromDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()];
}

/* -------------------- Dashboard -------------------- */

const dashboard = {
  async daily(date) {
    const target = date || new Date().toISOString().slice(0, 10);
    const state = await assignments._loadState();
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

export { teachers, routines, absences, assignments, dashboard };

export const repository = {
  health: async () => {
    if (!isFirebaseConfigured || !db) {
      return { ok: false, storageMode: 'firestore', error: 'Firebase not configured', projectId: firebaseConfig.projectId };
    }
    try {
      await getDocs(collection(db, COLLECTIONS.teachers));
      return { ok: true, storageMode: 'firestore', projectId: firebaseConfig.projectId };
    } catch (e) {
      return { ok: false, storageMode: 'firestore', error: e.message, projectId: firebaseConfig.projectId };
    }
  },
  reset: async () => {
    await requireFirebase();
    const batch = writeBatch(db);
    for (const name of Object.values(COLLECTIONS)) {
      const items = await fetchCollection(name);
      for (const item of items) batch.delete(doc(db, name, item.id));
    }
    await batch.commit();
    return { ok: true };
  },
  teachers,
  routines,
  absences,
  assignments,
  dashboard,
};
