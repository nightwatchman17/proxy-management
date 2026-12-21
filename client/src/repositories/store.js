import seedTeachers from '../data/teachers.json';
import seedRoutines from '../data/routines.json';
import seedTimeMap from '../data/timeMap.json';

const KEY = 'smart-proxy-manager:v1';
const VERSION = 1;

// Works in the browser and during Node-based tests/builds.
const memory = new Map();
const storage = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch { /* fall through */ }
  return {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  };
})();

let cache = null;

export const clone = (value) => JSON.parse(JSON.stringify(value));

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function defaultState() {
  return {
    version: VERSION,
    teachers: clone(seedTeachers),
    routines: clone(seedRoutines),
    absences: [],
    assignments: [],
    timeMap: clone(seedTimeMap),
    settings: { maxDailyClasses: 5 },
  };
}

/**
 * One-off cleanup for data saved before the one-proxy-per-class rule.
 * Cancels (never deletes) later duplicates of the same absent teacher's class
 * on the same date, so history stays intact.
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
    const key = [a.date, a.absentTeacherId, a.className, a.section || '']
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
  if (cache) return cache;
  try {
    const raw = storage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.version === VERSION) {
        const { state, changed } = migrateDuplicateClassAssignments(parsed);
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
  try { storage.setItem(KEY, JSON.stringify(state)); }
  catch (err) { console.error('Could not save to localStorage', err); }
  return state;
}

/** Mutator receives a deep copy. Return false to abort without saving. */
export function updateState(mutator) {
  const draft = clone(readState());
  const result = mutator(draft);
  if (result === false) return { ok: false, result: null, state: readState() };
  writeState(draft);
  return { ok: true, result, state: draft };
}

export function resetState() {
  cache = null;
  try { storage.removeItem(KEY); } catch { /* ignore */ }
  return readState();
}
