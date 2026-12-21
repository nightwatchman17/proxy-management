/**
 * Time utilities. All comparisons use actual minute intervals, NOT period numbers.
 * Times are HH:MM 24-hour strings.
 */

export function toMinutes(hhmm) {
  if (typeof hhmm !== 'string' || !/^\d{1,2}:\d{2}$/.test(hhmm)) {
    throw new Error(`Invalid time format: "${hhmm}" (expected HH:MM)`);
  }
  const [h, m] = hhmm.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) throw new Error(`Invalid time value: "${hhmm}"`);
  return h * 60 + m;
}

export function normalizeTime(hhmm) {
  const mins = toMinutes(hhmm);
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Returns true if [startA, endA) overlaps [startB, endB).
 * Touching endpoints (endA === startB) are NOT considered overlapping.
 */
export function intervalsOverlap(startA, endA, startB, endB) {
  const a1 = toMinutes(startA);
  const a2 = toMinutes(endA);
  const b1 = toMinutes(startB);
  const b2 = toMinutes(endB);
  if (a2 <= a1) throw new Error(`Invalid interval: ${startA}-${endA}`);
  if (b2 <= b1) throw new Error(`Invalid interval: ${startB}-${endB}`);
  return a1 < b2 && b1 < a2;
}

export function intervalKey(start, end) {
  return `${normalizeTime(start)}-${normalizeTime(end)}`;
}

export function formatInterval(start, end) {
  return `${normalizeTime(start)}–${normalizeTime(end)}`;
}
