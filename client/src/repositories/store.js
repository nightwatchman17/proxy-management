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

export function readState() {
  if (cache) return cache;
  try {
    const raw = storage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.version === VERSION) {
        cache = parsed;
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
