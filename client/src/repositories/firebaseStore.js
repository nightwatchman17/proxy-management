import {
  collection,
  doc,
  getDocs,
  setDoc,
  getDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, auth, isFirebaseConfigured } from '../firebase.js';
import { assertWriteAllowed, isDeveloperEmail } from '../auth/roles.js';
import seedTeachers from '../data/teachers.json';
import seedRoutines from '../data/routines.json';
import { todayLocalISO, isValidDateString } from '../utils/format.js';
import {
  buildTeacherDayLoad,
  validateCandidate,
  hasDuplicateActiveClassAssignment,
} from '../services/validation.js';
import { generateProxyPlan } from '../services/proxyEngine.js';
import {
  SEED_VERSION,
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
  isSeedOwnedTeacher,
  isSeedOwnedRoutine,
  preserveHistoryAcrossSeed,
  computeTeacherStats,
  planSaveAssignments,
  recommendProxyForRow,
  resolveAssignmentSlot,
  buildDailyDashboard,
  normalizeAbsenceType,
  computeSummaryStats,
} from '../services/domain.js';

const COLLECTIONS = {
  teachers: 'teachers',
  routines: 'routines',
  absences: 'absences',
  assignments: 'assignments',
  settings: 'settings',
};

const clone = (value) => JSON.parse(JSON.stringify(value));

/** Remove undefined values (Firestore rejects undefined fields). */
function cleanDoc(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

async function requireFirebase() {
  if (!isFirebaseConfigured() || !db) {
    throw new Error('Firebase is not configured. Set VITE_FIREBASE_* env vars and restart.');
  }
}

function isFirebaseDeveloper() {
  return Boolean(auth?.currentUser && isDeveloperEmail(auth.currentUser.email));
}

/** Client-side guard before any Firestore write (enforced server-side by firestore.rules too). */
async function requireDeveloperWrite() {
  assertWriteAllowed();
  await requireFirebase();
  if (!isFirebaseDeveloper()) {
    const err = new Error('Only the developer account (dream@example.com) can modify data.');
    err.code = 'permission-denied';
    throw err;
  }
}

async function fetchCollection(name) {
  await requireFirebase();
  const snap = await getDocs(collection(db, COLLECTIONS[name]));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}

/** Run batch operations in chunks of <= 400 writes. `ops` items are (batch) => void. */
async function commitOps(ops) {
  const list = asArray(ops);
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of list.slice(i, i + 400)) op(batch);
    await batch.commit();
  }
}

async function patchAssignmentRaw(id, patch) {
  assertWriteAllowed();
  await requireFirebase();
  const ref = doc(db, COLLECTIONS.assignments, id);
  await setDoc(ref, cleanDoc({ ...patch, id, updatedAt: new Date().toISOString() }), { merge: true });
  const snap = await getDoc(ref);
  return snap.exists() ? { ...snap.data(), id: snap.id } : null;
}

/** Raw batch insert used ONLY after planSaveAssignments validation. Never re-validates. */
async function persistMany(rows) {
  assertWriteAllowed();
  const now = new Date().toISOString();
  const entries = asArray(rows).map((a) => {
    const { _meta, id: _dropId, ...rest } = a;
    const hasProxy = Boolean(rest.proxyTeacherId);
    const id = uid('as');
    return cleanDoc({
      ...rest,
      id,
      proxyTeacherId: hasProxy ? rest.proxyTeacherId : null,
      proxyTeacherName: hasProxy ? (rest.proxyTeacherName || null) : null,
      status: ['ASSIGNED', 'APPROVED', 'UNASSIGNED'].includes(rest.status)
        ? rest.status
        : (hasProxy ? 'ASSIGNED' : 'UNASSIGNED'),
      generatedAt: rest.generatedAt || now,
      updatedAt: now,
    });
  });
  if (entries.length) {
    await commitOps(entries.map((e) => (batch) => {
      batch.set(doc(db, COLLECTIONS.assignments, e.id), e);
    }));
  }
  return clone(entries);
}

async function getSettingsRaw() {
  await requireFirebase();
  const snap = await getDoc(doc(db, COLLECTIONS.settings, 'config'));
  return snap.exists() ? snap.data() : {};
}

async function getMaxLimit() {
  const settings = await getSettingsRaw();
  return Number.isFinite(settings.maxDailyClasses) ? settings.maxDailyClasses : 5;
}

async function getCurrentDate() {
  // Pure read — never writes settings/config (safe for read-only viewers).
  const settings = await getSettingsRaw();
  const d = str(settings.currentDate);
  if (isValidDateString(d)) return d;
  return todayLocalISO();
}

async function setCurrentDate(date) {
  await requireDeveloperWrite();
  const d = str(date);
  if (!isValidDateString(d)) return;
  await setDoc(doc(db, COLLECTIONS.settings, 'config'), { currentDate: d }, { merge: true });
}

/* ------------------------------------------------------------------ */
/* Versioned seed + safe migration (preserves absences & assignments)  */
/* ------------------------------------------------------------------ */

async function runSeed({ force = false, resetMaxDailyClasses = false } = {}) {
  await requireDeveloperWrite();
  const settingsRef = doc(db, COLLECTIONS.settings, 'config');
  const settingsSnap = await getDoc(settingsRef);
  const settingsData = settingsSnap.exists() ? settingsSnap.data() : {};

  if (!force && settingsData.seeded === true && settingsData.seedVersion === SEED_VERSION) {
    return;
  }

  const [teacherDocs, routineDocs, absenceDocs, assignmentDocs] = await Promise.all([
    getDocs(collection(db, COLLECTIONS.teachers)).then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id }))),
    getDocs(collection(db, COLLECTIONS.routines)).then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id }))),
    getDocs(collection(db, COLLECTIONS.absences)).then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id }))),
    getDocs(collection(db, COLLECTIONS.assignments)).then((s) => s.docs.map((d) => ({ ...d.data(), id: d.id }))),
  ]);

  const { absences, assignments, extraStubs } = preserveHistoryAcrossSeed({
    absences: absenceDocs,
    assignments: assignmentDocs,
    oldTeachers: teacherDocs,
    seedTeachers,
  });

  const seedTeacherIds = new Set(seedTeachers.map((t) => t.id));
  const seedRoutineIds = new Set(seedRoutines.map((r) => r.id));
  const stubById = new Map(extraStubs.map((s) => [s.id, {
    ...s,
    position: s.position || 'Archived (not in LELLC list)',
  }]));

  const ops = [];

  // 1. Upsert canonical seed teachers (99).
  for (const t of seedTeachers) {
    const normalized = cleanDoc(normalizeTeacher(t, t.id));
    ops.push((batch) => batch.set(doc(db, COLLECTIONS.teachers, t.id), normalized, { merge: true }));
  }

  // 2. Deactivate archival stubs still referenced by historical records; delete unreferenced old seed teachers.
  const keepArchivedIds = new Set(stubById.keys());
  for (const old of teacherDocs) {
    if (!isSeedOwnedTeacher(old)) continue; // never touch custom `t_*` teachers
    if (seedTeacherIds.has(old.id)) continue;
    if (keepArchivedIds.has(old.id)) {
      const stub = cleanDoc(stubById.get(old.id));
      ops.push((batch) => batch.set(doc(db, COLLECTIONS.teachers, old.id), stub, { merge: true }));
    } else {
      ops.push((batch) => batch.delete(doc(db, COLLECTIONS.teachers, old.id)));
    }
  }

  // 3. Upsert canonical seed routines (sr_*); remove stale seed-owned routines (ndmsc-b*, jidsc-b*, old sr_*).
  for (const r of seedRoutines) {
    const normalized = cleanDoc(normalizeRoutine(r, r.id));
    ops.push((batch) => batch.set(doc(db, COLLECTIONS.routines, r.id), normalized, { merge: true }));
  }
  for (const old of routineDocs) {
    if (!isSeedOwnedRoutine(old)) continue; // never touch custom `r_*` routines
    if (seedRoutineIds.has(old.id)) continue;
    ops.push((batch) => batch.delete(doc(db, COLLECTIONS.routines, old.id)));
  }

  // 4. Persist remapped absences (and delete any that were deduped away).
  const keptAbsenceIds = new Set(absences.map((a) => a.id));
  for (const a of absences) {
    const clean = cleanDoc({
      ...a,
      id: a.id,
      date: str(a.date),
      teacherId: str(a.teacherId),
      reason: str(a.reason),
      createdAt: str(a.createdAt) || new Date().toISOString(),
    });
    ops.push((batch) => batch.set(doc(db, COLLECTIONS.absences, a.id), clean, { merge: true }));
  }
  for (const old of absenceDocs) {
    if (!keptAbsenceIds.has(old.id)) {
      ops.push((batch) => batch.delete(doc(db, COLLECTIONS.absences, old.id)));
    }
  }

  // 5. Persist remapped assignments (must satisfy isAssignment rules, including updatedAt).
  const nowIso = new Date().toISOString();
  for (const a of assignments) {
    const hasProxy = Boolean(a.proxyTeacherId);
    const status = a.status === 'CANCELLED'
      ? 'CANCELLED'
      : ['ASSIGNED', 'APPROVED', 'UNASSIGNED'].includes(a.status)
        ? a.status
        : (hasProxy ? 'ASSIGNED' : 'UNASSIGNED');
    const clean = cleanDoc({
      id: a.id,
      date: str(a.date),
      routineSlotId: str(a.routineSlotId),
      absentTeacherId: str(a.absentTeacherId),
      absentTeacherName: str(a.absentTeacherName) || str(a.absentTeacherId),
      className: str(a.className),
      section: str(a.section),
      subject: str(a.subject),
      periodLabel: str(a.periodLabel),
      startTime: str(a.startTime),
      endTime: str(a.endTime),
      version: str(a.version),
      proxyTeacherId: hasProxy ? str(a.proxyTeacherId) : null,
      proxyTeacherName: hasProxy ? (str(a.proxyTeacherName) || null) : null,
      status,
      note: str(a.note),
      generatedAt: str(a.generatedAt) || nowIso,
      updatedAt: nowIso,
    });
    ops.push((batch) => batch.set(doc(db, COLLECTIONS.assignments, a.id), clean, { merge: true }));
  }

  await commitOps(ops);

  // 6. Mark settings as seeded at SEED_VERSION (preserve user's maxDailyClasses unless resetting).
  const maxDailyClasses = !resetMaxDailyClasses && Number.isFinite(settingsData.maxDailyClasses)
    ? settingsData.maxDailyClasses
    : 5;
  const currentDate = force || !isValidDateString(settingsData.currentDate)
    ? todayLocalISO()
    : settingsData.currentDate;
  await setDoc(settingsRef, {
    seeded: true,
    seedVersion: SEED_VERSION,
    classDedupeMigrated: true,
    maxDailyClasses,
    currentDate,
  }, { merge: true });
}

let seedPromise = null;

function ensureSeeded() {
  // Viewers (or unauthenticated callers) never run seed/migration writes — pure reads only.
  if (!isFirebaseDeveloper()) return Promise.resolve();
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      console.error('[Firestore] Seed/migration failed:', err);
      throw err;
    }).finally(() => {
      seedPromise = null;
    });
  }
  return seedPromise;
}

async function teacherStats(date) {
  await ensureSeeded();
  const [teachers, routines, assignments, absences, maxDailyClasses] = await Promise.all([
    fetchCollection('teachers'),
    fetchCollection('routines'),
    fetchCollection('assignments'),
    fetchCollection('absences'),
    getMaxLimit(),
  ]);
  return computeTeacherStats({ teachers, routines, assignments, absences, date, maxDailyClasses });
}

const teachers = {
  async list() {
    await ensureSeeded();
    return fetchCollection('teachers');
  },
  async get(id) {
    await ensureSeeded();
    const snap = await getDoc(doc(db, COLLECTIONS.teachers, id));
    return snap.exists() ? { ...snap.data(), id: snap.id } : null;
  },
  async withStats(date) {
    return teacherStats(date || new Date().toISOString().slice(0, 10));
  },
  async listWithStats(date) {
    return this.withStats(date);
  },
  async create(payload) {
    await requireDeveloperWrite();
    await ensureSeeded();
    if (!str(payload?.name)) throw new Error('Name is required');
    const existing = await fetchCollection('teachers');
    const id = uid('t');
    const teacher = normalizeTeacher(payload, id);
    assertUniqueEmpId(existing, teacher.empId, id);
    await setDoc(doc(db, COLLECTIONS.teachers, id), cleanDoc(teacher));
    return clone(teacher);
  },
  async update(id, patch) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const existing = await fetchCollection('teachers');
    const current = existing.find((t) => t.id === id);
    if (!current) throw new Error('Teacher not found');
    const candidate = normalizeTeacher({ ...current, ...patch, id }, id);
    if (!candidate.name) throw new Error('Name is required');
    assertUniqueEmpId(existing, candidate.empId, id);
    await setDoc(doc(db, COLLECTIONS.teachers, id), cleanDoc(candidate), { merge: true });
    return clone(candidate);
  },
  async remove(id) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const batch = writeBatch(db);
    batch.delete(doc(db, COLLECTIONS.teachers, id));
    await batch.commit();
    return true;
  },
};

const routines = {
  async list(filters = {}) {
    await ensureSeeded();
    let items = await fetchCollection('routines');
    if (filters.day) {
      const day = normalizeDay(filters.day);
      items = items.filter((r) => r.day === day);
    }
    if (filters.version) items = items.filter((r) => r.version === filters.version);
    if (filters.teacherId) items = items.filter((r) => r.teacherId === filters.teacherId);
    return items;
  },
  async get(id) {
    await ensureSeeded();
    const snap = await getDoc(doc(db, COLLECTIONS.routines, id));
    return snap.exists() ? { ...snap.data(), id: snap.id } : null;
  },
  async create(payload) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const teacherList = await fetchCollection('teachers');
    const teacher = teacherList.find((t) => t.id === payload.teacherId);
    if (!teacher) throw new Error('Please select a valid teacher');
    const id = uid('r');
    const slot = normalizeRoutine({ ...payload, teacherName: str(payload.teacherName) || teacher.name }, id);
    validateRoutine(slot);
    await setDoc(doc(db, COLLECTIONS.routines, id), cleanDoc(slot));
    return clone(slot);
  },
  async update(id, patch) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const snap = await getDoc(doc(db, COLLECTIONS.routines, id));
    if (!snap.exists()) throw new Error('Routine slot not found');
    const merged = { ...snap.data(), ...patch, id };
    const teacherList = await fetchCollection('teachers');
    const teacher = teacherList.find((t) => t.id === merged.teacherId);
    if (!teacher) throw new Error('Please select a valid teacher');
    if (patch.teacherId && patch.teacherName === undefined) merged.teacherName = teacher.name;
    const slot = normalizeRoutine(merged, id);
    validateRoutine(slot);
    await setDoc(doc(db, COLLECTIONS.routines, id), cleanDoc(slot), { merge: true });
    return clone(slot);
  },
  /**
   * Atomically apply updates/creates/deletions scoped to ONE teacher's routine.
   * Validates ownership of every update/delete ID before committing a single batch
   * (chunks only if batch ever exceeds 400 ops, which never happens for one teacher).
   */
  async applyTeacherChanges(payload = {}) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const [teacherList, allRoutines] = await Promise.all([
      fetchCollection('teachers'),
      fetchCollection('routines'),
    ]);
    const plan = prepareTeacherRoutineWrite({
      teacherId: payload?.teacherId,
      upserts: payload?.upserts || [],
      deleteIds: payload?.deleteIds || [],
      currentRoutines: allRoutines,
      teachers: teacherList,
      idFactory: () => uid('r'),
    });
    const ops = [
      ...plan.upserts.map((s) => (batch) => batch.set(doc(db, COLLECTIONS.routines, s.id), cleanDoc(s))),
      ...plan.deleteIds.map((id) => (batch) => batch.delete(doc(db, COLLECTIONS.routines, id))),
    ];
    if (ops.length <= 400) {
      if (ops.length) {
        const batch = writeBatch(db);
        for (const op of ops) op(batch);
        await batch.commit();
      }
    } else {
      await commitOps(ops);
    }
    const teacherRoutines = await routines.list({ teacherId: plan.teacherId });
    return {
      ok: true,
      teacherId: plan.teacherId,
      created: plan.newIds.length,
      updated: plan.updateIds.length,
      deleted: plan.deleteIds.length,
      teacherRoutines,
    };
  },

  async remove(id) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const batch = writeBatch(db);
    batch.delete(doc(db, COLLECTIONS.routines, id));
    await batch.commit();
    return true;
  },
  async bulkReplace(items) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const normalized = asArray(items).map((p, i) => normalizeRoutine(p, p.id || uid('r') || `r_${i + 1}`));
    normalized.forEach(validateRoutine);
    const existing = await fetchCollection('routines');
    const nextIds = new Set(normalized.map((r) => r.id));
    const ops = [];
    for (const r of normalized) {
      const clean = cleanDoc(r);
      ops.push((batch) => batch.set(doc(db, COLLECTIONS.routines, r.id), clean));
    }
    for (const old of existing) {
      if (!nextIds.has(old.id)) ops.push((batch) => batch.delete(doc(db, COLLECTIONS.routines, old.id)));
    }
    await commitOps(ops);
    return { ok: true, count: normalized.length };
  },
};

const absences = {
  async list(filters = {}) {
    await ensureSeeded();
    let items = await fetchCollection('absences');
    if (filters.date) items = items.filter((a) => a.date === filters.date);
    if (filters.teacherId) items = items.filter((a) => a.teacherId === filters.teacherId);
    return items.sort((a, b) => (a.date + a.teacherId).localeCompare(b.date + b.teacherId));
  },

  async set(date, entries, reason = undefined) {
    await requireDeveloperWrite();
    await ensureSeeded();
    if (!date) throw new Error('date is required');
    const idList = [...new Set(asArray(entries).map((e) => (typeof e === 'string' ? e : str(e && e.teacherId))).filter(Boolean))];
    const idSet = new Set(idList);
    const all = await fetchCollection('absences');
    const existingForDate = all.filter((a) => a.date === date);
    const now = new Date().toISOString();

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

    const toWrite = [];
    const toDelete = [];
    const nextForDate = [];
    const keptTeacherIds = new Set();

    for (const a of existingForDate) {
      if (!idSet.has(a.teacherId)) {
        toDelete.push(a.id);
        continue;
      }
      keptTeacherIds.add(a.teacherId);
      const nextType = typeMap.has(a.teacherId) ? typeMap.get(a.teacherId) : normalizeAbsenceType(a.type);
      const nextReason = reasonMap.has(a.teacherId) ? reasonMap.get(a.teacherId) : str(a.reason);
      const docData = { id: a.id, date, teacherId: a.teacherId, type: nextType, reason: nextReason, createdAt: a.createdAt || now };
      toWrite.push(docData);
      nextForDate.push(docData);
    }
    for (const teacherId of idList) {
      if (keptTeacherIds.has(teacherId)) continue;
      const docData = {
        id: uid('a'), date, teacherId,
        type: typeMap.get(teacherId) || 'Absent',
        reason: reasonMap.has(teacherId) ? reasonMap.get(teacherId) : '',
        createdAt: now,
      };
      toWrite.push(docData);
      nextForDate.push(docData);
    }

    await commitOps([
      ...toWrite.map((d) => (batch) => batch.set(doc(db, COLLECTIONS.absences, d.id), cleanDoc(d), { merge: true })),
      ...toDelete.map((id) => (batch) => batch.delete(doc(db, COLLECTIONS.absences, id))),
    ]);
    return clone(nextForDate);
  },

  async add(date, teacherId, reason = '') {
    await requireDeveloperWrite();
    await ensureSeeded();
    const all = await fetchCollection('absences');
    const existing = all.find((a) => a.date === date && a.teacherId === teacherId);
    if (existing) return clone(existing);
    const entry = { id: uid('a'), date, teacherId: str(teacherId), reason: reason === undefined ? '' : str(reason), createdAt: new Date().toISOString() };
    await setDoc(doc(db, COLLECTIONS.absences, entry.id), cleanDoc(entry));
    return clone(entry);
  },

  async remove(date, teacherId) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const all = await fetchCollection('absences');
    const matches = all.filter((a) => a.date === date && a.teacherId === teacherId);
    await commitOps(matches.map((m) => (batch) => batch.delete(doc(db, COLLECTIONS.absences, m.id))));
    return matches.length > 0;
  },
};

const assignments = {
  async list(filters = {}) {
    await ensureSeeded();
    let items = await fetchCollection('assignments');
    if (filters.date) items = items.filter((a) => a.date === filters.date);
    if (filters.status) items = items.filter((a) => a.status === filters.status);
    if (filters.teacherId) {
      items = items.filter((a) => a.proxyTeacherId === filters.teacherId || a.absentTeacherId === filters.teacherId);
    }
    return items.sort((a, b) => {
      const d = String(a.date).localeCompare(String(b.date));
      return d || String(a.startTime || '').localeCompare(String(b.startTime || ''));
    });
  },
  async get(id) {
    await ensureSeeded();
    const snap = await getDoc(doc(db, COLLECTIONS.assignments, id));
    return snap.exists() ? { ...snap.data(), id: snap.id } : null;
  },

  async createMany(items) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const rows = asArray(items);
    if (rows.some((a) => !str(a?.date))) throw new Error('date is required for every assignment');
    if (!rows.length) return [];
    const [teachersList, routinesList, absencesList, assignmentsList, maxDailyClasses] = await Promise.all([
      fetchCollection('teachers'),
      fetchCollection('routines'),
      fetchCollection('absences'),
      fetchCollection('assignments'),
      getMaxLimit(),
    ]);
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
        teachers: teachersList,
        routines: routinesList,
        absences: absencesList,
        assignments: assignmentsList,
        maxDailyClasses,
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

  async update(id, patch = {}) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const [snap, teachersList, routinesList, absencesList, assignmentsList, maxDailyClasses] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.assignments, id)),
      fetchCollection('teachers'),
      fetchCollection('routines'),
      fetchCollection('absences'),
      fetchCollection('assignments'),
      getMaxLimit(),
    ]);
    if (!snap.exists()) throw new Error('Assignment not found');
    const existing = { ...snap.data(), id: snap.id };
    const merged = { ...existing, ...patch, id, date: existing.date };
    if (existing.status === 'CANCELLED' && patch.status === undefined && patch.proxyTeacherId !== undefined) {
      merged.status = patch.proxyTeacherId ? 'ASSIGNED' : 'UNASSIGNED';
    }
    const nextStatus = merged.status || existing.status;
    const nextProxyId = merged.proxyTeacherId;

    if (nextStatus !== 'CANCELLED' && hasDuplicateActiveClassAssignment(assignmentsList, merged, id)) {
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
      const teacher = teachersList.find((t) => t.id === nextProxyId);
      if (!teacher) throw new Error('Proxy teacher not found');
      if (!isValidTimeInterval(merged.startTime, merged.endTime)) {
        throw new Error(`Invalid time interval ${merged.startTime}-${merged.endTime}`);
      }
      const slot = resolveAssignmentSlot(merged, routinesList, existing.date);
      const absentTeacherIds = new Set(absencesList.filter((a) => a.date === existing.date).map((a) => a.teacherId));
      absentTeacherIds.add(existing.absentTeacherId);
      const loadMap = buildTeacherDayLoad({
        date: existing.date,
        routines: routinesList.filter((r) => r.day === slot.day),
        assignments: assignmentsList,
      });
      const v = validateCandidate({
        candidate: teacher,
        slot,
        date: existing.date,
        absentTeacherIds,
        loadMap,
        maxDailyClasses,
        ignoreAssignmentId: id,
      });
      if (!v.ok) {
        const err = new Error(`Cannot assign ${teacher.name}: ${v.reasons.join('; ')}`);
        err.reasons = v.reasons;
        throw err;
      }
    }

    if (nextProxyId) {
      const teacher = teachersList.find((t) => t.id === nextProxyId);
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

    const nextPatch = { proxyTeacherId: null, proxyTeacherName: null, status: 'UNASSIGNED' };
    if (patch.note !== undefined) nextPatch.note = str(patch.note);
    return patchAssignmentRaw(id, nextPatch);
  },

  async regenerate(id) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const [snap, teachersList, routinesList, absencesList, assignmentsList, maxDailyClasses] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.assignments, id)),
      fetchCollection('teachers'),
      fetchCollection('routines'),
      fetchCollection('absences'),
      fetchCollection('assignments'),
      getMaxLimit(),
    ]);
    if (!snap.exists()) throw new Error('Assignment not found');
    const existing = { ...snap.data(), id: snap.id };
    if (hasDuplicateActiveClassAssignment(assignmentsList, { ...existing, date: existing.date }, id)) {
      throw new Error(`Class ${existing.className} already has another active assignment on ${existing.date}`);
    }
    const slot = resolveAssignmentSlot(existing, routinesList, existing.date);
    const chosen = recommendProxyForRow({
      date: existing.date,
      slot,
      teachers: teachersList,
      routines: routinesList,
      assignments: assignmentsList,
      absences: absencesList,
      maxDailyClasses,
      ignoreAssignmentId: id,
    });
    return patchAssignmentRaw(id, {
      proxyTeacherId: chosen ? chosen.id : null,
      proxyTeacherName: chosen ? chosen.name : null,
      status: chosen ? 'ASSIGNED' : 'UNASSIGNED',
      note: chosen ? 'Regenerated' : 'No eligible teacher available (regenerated).',
    });
  },

  async previewRow(date, row, stagedRows = []) {
    await ensureSeeded();
    const [teachersList, routinesList, absencesList, assignmentsList, maxDailyClasses] = await Promise.all([
      fetchCollection('teachers'),
      fetchCollection('routines'),
      fetchCollection('absences'),
      fetchCollection('assignments'),
      getMaxLimit(),
    ]);
    const slot = resolveAssignmentSlot(row, routinesList, date);
    if (!isValidTimeInterval(slot.startTime, slot.endTime)) {
      throw new Error(`Invalid row time interval ${slot.startTime}-${slot.endTime}`);
    }
    const chosen = recommendProxyForRow({
      date,
      slot,
      teachers: teachersList,
      routines: routinesList,
      assignments: assignmentsList,
      absences: absencesList,
      maxDailyClasses,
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
    await ensureSeeded();
    const all = await fetchCollection('assignments');
    return clone(all.find((a) => a.routineSlotId === routineSlotId && a.date === date && a.status !== 'CANCELLED') || null);
  },

  async generate(date, absentTeacherIds) {
    await requireDeveloperWrite();
    await ensureSeeded();
    if (!date) throw new Error('date is required');
    await absences.set(date, asArray(absentTeacherIds), undefined);
    const [teachersList, routinesList, assignmentsList, maxDailyClasses] = await Promise.all([
      fetchCollection('teachers'),
      fetchCollection('routines'),
      fetchCollection('assignments'),
      getMaxLimit(),
    ]);
    const plan = generateProxyPlan({
      date,
      day: dayNameFromDate(date),
      teachers: teachersList,
      routines: routinesList,
      absentTeacherIds: asArray(absentTeacherIds),
      existingAssignments: assignmentsList,
      maxDailyClasses,
    });
    plan.assignments = plan.assignments.map((a) => ({ ...a, id: uid('plan') }));
    return clone(plan);
  },

  async save(date, items) {
    await requireDeveloperWrite();
    await ensureSeeded();
    if (!date) throw new Error('date is required');
    if (!asArray(items).length) throw new Error('assignments array is required');
    const [teachersList, routinesList, absencesList, assignmentsList, maxDailyClasses] = await Promise.all([
      fetchCollection('teachers'),
      fetchCollection('routines'),
      fetchCollection('absences'),
      fetchCollection('assignments'),
      getMaxLimit(),
    ]);
    const plan = planSaveAssignments({
      date,
      items,
      teachers: teachersList,
      routines: routinesList,
      absences: absencesList,
      assignments: assignmentsList,
      maxDailyClasses,
    });
    if (plan.errors.length) {
      const err = new Error(`Cannot save ${plan.errors.length} row(s) — nothing was saved. Review the conflicts listed below.`);
      err.errors = plan.errors;
      throw err;
    }
    return persistMany(plan.toCreate);
  },

  async removeByDate(date) {
    await requireDeveloperWrite();
    await ensureSeeded();
    const all = await fetchCollection('assignments');
    const matches = all.filter((a) => a.date === date);
    await commitOps(matches.map((m) => (batch) => batch.delete(doc(db, COLLECTIONS.assignments, m.id))));
    return matches.length;
  },
};

const dashboard = {
  async daily(date) {
    await ensureSeeded();
    const [teachersList, routinesList, assignmentsList, absencesList, maxDailyClasses] = await Promise.all([
      fetchCollection('teachers'),
      fetchCollection('routines'),
      fetchCollection('assignments'),
      fetchCollection('absences'),
      getMaxLimit(),
    ]);
    return clone(buildDailyDashboard({
      teachers: teachersList,
      routines: routinesList,
      assignments: assignmentsList,
      absences: absencesList,
      maxDailyClasses,
      date,
    }));
  },
};

const settings = {
  getCurrentDate,
  setCurrentDate,
};

export const repository = {
  health: async () => {
    await requireFirebase();
    return { ok: true, storageMode: 'firestore' };
  },
  reset: async () => {
    await requireDeveloperWrite();
    for (const name of Object.values(COLLECTIONS)) {
      const snap = await getDocs(collection(db, name));
      await commitOps(snap.docs.map((d) => (batch) => batch.delete(doc(db, name, d.id))));
    }
    seedPromise = null;
    await runSeed({ force: true, resetMaxDailyClasses: true });
    return { ok: true };
  },
  teachers,
  routines,
  absences,
  assignments,
  dashboard,
  settings,
};

export { ensureSeeded, runSeed };
export default repository;
