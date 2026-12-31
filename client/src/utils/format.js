export function todayLocalISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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
