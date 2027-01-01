export function todayLocalISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function shiftDate(dateStr, days) {
  if (!isValidDateString(dateStr)) return null;
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d.toISOString().slice(0, 10);
}

export function addMonths(dateStr, months) {
  if (!isValidDateString(dateStr)) return null;
  const d = new Date(`${dateStr}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + Number(months));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

export function startOfMonth(dateStr) {
  if (!isValidDateString(dateStr)) return null;
  return `${dateStr.slice(0, 7)}-01`;
}

export function monthLabel(dateStr) {
  if (!isValidDateString(dateStr)) return '';
  const d = new Date(`${dateStr}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function isValidMonthString(value) {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Inclusive default summary range: 1 January of dateStr's year through dateStr. */
export function ytdRange(dateStr) {
  if (!isValidDateString(dateStr)) return { fromDate: null, toDate: null };
  return { fromDate: `${dateStr.slice(0, 4)}-01-01`, toDate: dateStr };
}

/** Inclusive full calendar month range for a `YYYY-MM` value (UTC-safe, leap-year aware). */
export function monthRange(monthStr) {
  if (!isValidMonthString(monthStr)) return { fromDate: null, toDate: null };
  const year = Number(monthStr.slice(0, 4));
  const monthIndex = Number(monthStr.slice(5, 7)); // 1-based month number
  const lastDay = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  return {
    fromDate: `${monthStr}-01`,
    toDate: `${monthStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function formatDateLabel(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const WORK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const DAY_FROM_DATE = (dateStr) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()];
};
export { DAY_FROM_DATE };

export function teacherLabel(t) {
  if (!t) return '—';
  return t.empId ? `${t.empId} · ${t.name}` : t.name;
}

export function formatErrorList(err) {
  const lines = [];
  if (Array.isArray(err?.errors) && err.errors.length) {
    for (const e of err.errors) {
      const who = [e.absentTeacherName, e.className].filter(Boolean).join(' — ') || e.routineSlotId || 'Row';
      const detail = e.reasons?.length ? e.reasons.join('; ') : (e.error || 'Invalid assignment');
      lines.push(`${who}: ${detail}`);
    }
    return { title: err.message || 'Some rows could not be saved. Nothing was saved.', lines };
  }
  const linesFromReasons = Array.isArray(err?.reasons) && err.reasons.length ? err.reasons : [];
  return { title: err?.message || String(err || 'Something went wrong'), lines: linesFromReasons };
}

export function sortByDir(items, key, dir, getter) {
  const mul = dir === 'desc' ? -1 : 1;
  const get = getter || ((item) => item[key]);
  return [...items].sort((a, b) => {
    const va = get(a);
    const vb = get(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mul;
    return String(va ?? '').localeCompare(String(vb ?? ''), undefined, { numeric: true }) * mul;
  });
}
