import seedTeachers from '../data/teachers.json';
import seedRoutines from '../data/routines.json';
import seedTimeMap from '../data/timeMap.json';
import { assertWriteAllowed } from '../auth/roles.js';
import {
  SEED_VERSION,
  normalizeTeacher,
  normalizeRoutine,
  isSeedOwnedTeacher,
  isSeedOwnedRoutine,
  preserveHistoryAcrossSeed,
  uid,
} from '../services/domain.js';

const KEY = 'smart-proxy-manager:v1';
const VERSION = 1;

// In-memory fallback used during Node-based tests/builds or when localStorage is unavailable.
const memory = new Map();
const memoryStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch { /* fall through */ }
  return memoryStorage;
}

let cache = null;
let cacheStorage = null;

export const clone = (value) => JSON.parse(JSON.stringify(value));
export { uid };

function defaultState() {
  return {
    version: VERSION,
    seedVersion: SEED_VERSION,
    teachers: seedTeachers.map((t) => normalizeTeacher(t, t.id)),
    routines: seedRoutines.map((r) => normalizeRoutine(r, r.id)),
    absences: [],
    assignments: [],
    timeMap: clone(seedTimeMap),
    settings: { maxDailyClasses: 5, classDedupeMigrated: true },
  };
}

/**
 * Upgrade bundled seed data (teachers, routines, timeMap) to SEED_VERSION while
 * preserving user-created teachers (`t_*` other than legacy `t_028`), user-created
 * routines (`r_*`), absences, assignments, and settings.maxDailyClasses.
 * Historical records referencing removed legacy seed teachers are remapped to
 * canonical teacher IDs (or kept with a deactivated archival teacher stub).
 */
function migrateSeedVersion(state) {
  if (state?.seedVersion === SEED_VERSION) return { state, changed: false };
  const oldTeachers = Array.isArray(state.teachers) ? state.teachers : [];
  const oldRoutines = Array.isArray(state.routines) ? state.routines : [];

  const { absences, assignments, extraStubs } = preserveHistoryAcrossSeed({
    absences: state.absences || [],
    assignments: state.assignments || [],
    oldTeachers,
    seedTeachers,
  });

  const preservedTeachers = oldTeachers
    .filter((t) => !isSeedOwnedTeacher(t))
    .map((t) => normalizeTeacher(t, t.id));

  const preservedRoutines = oldRoutines
    .filter((r) => !isSeedOwnedRoutine(r))
    .map((r, i) => normalizeRoutine(r, r.id || `r_${i + 1}`));

  const next = {
    ...state,
    version: VERSION,
    seedVersion: SEED_VERSION,
    teachers: [
      ...seedTeachers.map((t) => normalizeTeacher(t, t.id)),
      ...preservedTeachers,
      ...extraStubs.filter((s) => !preservedTeachers.some((p) => p.id === s.id)),
    ],
    routines: [
      ...seedRoutines.map((r) => normalizeRoutine(r, r.id)),
      ...preservedRoutines,
    ],
    absences,
    assignments,
    timeMap: clone(seedTimeMap),
    settings: {
      ...(state.settings || {}),
      maxDailyClasses: Number.isFinite(state.settings?.maxDailyClasses) ? state.settings.maxDailyClasses : 5,
      classDedupeMigrated: state.settings?.classDedupeMigrated ?? true,
    },
  };
  return { state: next, changed: true };
}

/**
 * One-off cleanup for data saved before the one-proxy-per-class rule.
 * Cancels (never deletes) later duplicates of the same class on the same date.
 */
function migrateDuplicateClassAssignments(state) {
  if (state?.settings?.classDedupeMigrated || !Array.isArray(state.assignments)) {
    return { state, changed: false };
  }
  let changed = false;
  const seen = new Map();
  const ordered = [...state.assignments].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || '')) ||
    String(a.startTime || '').localeCompare(String(b.startTime || '')) ||
    String(a.id || '').localeCompare(String(b.id || ''))
  );
  for (const a of ordered) {
    if (a.status === 'CANCELLED') continue;
    const key = [a.date, a.className, a.section || '']
      .map((v) => String(v ?? '').trim().toLowerCase())
      .join('|');
    if (seen.has(key)) {
      a.status = 'CANCELLED';
      a.note = 'Auto-cancelled: duplicate proxy for the same class/date';
      a.updatedAt = new Date().toISOString();
      changed = true;
    } else {
      seen.set(key, a.id);
    }
  }
  state.settings = { ...(state.settings || {}), classDedupeMigrated: true };
  return { state, changed: true };
}

export function readState() {
  const storage = getStorage();
  if (cache && cacheStorage === storage) return cache;
  cache = null;
  cacheStorage = storage;
  try {
    const raw = storage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.version === VERSION) {
        let state = parsed;
        let changed = false;
        const seedMig = migrateSeedVersion(state);
        state = seedMig.state;
        changed = changed || seedMig.changed;
        const dupMig = migrateDuplicateClassAssignments(state);
        state = dupMig.state;
        changed = changed || dupMig.changed;
        cache = state;
        if (changed) writeState(cache);
        return cache;
      }
    }
  } catch { /* reseed on corrupt data */ }
  cache = defaultState();
  writeState(cache);
  return cache;
}

export function writeState(state) {
  cache = state;
  cacheStorage = getStorage();
  try { cacheStorage.setItem(KEY, JSON.stringify(state)); }
  catch (err) { console.error('Could not save to localStorage', err); }
  return state;
}

/** Mutator receives a deep copy. Return false to abort without saving. */
export function updateState(mutator) {
  assertWriteAllowed();
  const draft = clone(readState());
  const result = mutator(draft);
  if (result === false) return { ok: false, result: null, state: readState() };
  writeState(draft);
  return { ok: true, result, state: draft };
}

export function resetState() {
  assertWriteAllowed();
  cache = null;
  try { getStorage().removeItem(KEY); } catch { /* ignore */ }
  return readState();
}
