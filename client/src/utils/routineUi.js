import { WORK_DAYS } from './format.js';
import timeMap from '../data/timeMap.json';

export const WORK_DAYS_LIST = [...WORK_DAYS];
export const ALL_DAYS_LIST = [...WORK_DAYS, 'Friday', 'Saturday'];

export const DAY_SHORT = {
  Sunday: 'Sun',
  Monday: 'Mon',
  Tuesday: 'Tue',
  Wednesday: 'Wed',
  Thursday: 'Thu',
  Friday: 'Fri',
  Saturday: 'Sat',
};

export const VERSION_SCHOOL_NAMES = {
  NDMSC: 'Narayankul Dream Model School & College',
  JIDSC: 'Japan International Dream School & College',
};

export function formatShortTime(hhmm) {
  const s = String(hhmm || '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return s;
  return `${Number(m[1])}:${m[2]}`;
}

export function formatCompactRange(start, end) {
  if (!start || !end) return '';
  return `${formatShortTime(start)}–${formatShortTime(end)}`;
}

/**
 * Period bell-time reference `{ [period]: [start, end] }` for a routine table.
 * Uses each period's existing class times when present, falling back to the
 * table's clock schedule (or U) for periods that have no classes yet.
 */
export function resolvePeriodTimeMap(itemsWithPeriod = [], periods = [1, 2, 3, 4, 5, 6, 7], clockHint = 'U') {
  const fallbackClock = timeMap[clockHint] ? clockHint : 'U';
  const map = {};
  for (const p of periods) {
    const counts = new Map();
    let bestKey = null;
    let bestCount = 0;
    for (const it of itemsWithPeriod) {
      if (Number(it.period) !== Number(p)) continue;
      const st = String(it.startTime || '').trim();
      const et = String(it.endTime || '').trim();
      if (!st || !et) continue;
      const k = `${st}|${et}`;
      const next = (counts.get(k) || 0) + 1;
      counts.set(k, next);
      if (next > bestCount) { bestCount = next; bestKey = k; }
    }
    if (bestKey) {
      map[p] = bestKey.split('|');
    } else {
      map[p] = timeMap[fallbackClock]?.[String(p)] || timeMap.U[String(p)];
    }
  }
  return map;
}

/** Emp ID numeric-aware ascending; blank Emp IDs sort last, then teacher name. */
export function compareBlocksByEmpId(a, b) {
  const ea = String(a.empId || '').trim();
  const eb = String(b.empId || '').trim();
  if (ea && eb && ea !== eb) {
    const na = Number(ea);
    const nb = Number(eb);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return ea.localeCompare(eb);
  }
  if (ea && !eb) return -1;
  if (!ea && eb) return 1;
  return a.teacherName.localeCompare(b.teacherName) || a.version.localeCompare(b.version);
}
