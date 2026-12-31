import React, { useEffect, useMemo, useState } from 'react';
import { Search, Plus, Pencil, Trash2, RefreshCw, X, AlertCircle } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import timeMap from '../data/timeMap.json';
import Modal from '../components/Modal.jsx';
import Pagination from '../components/Pagination.jsx';
import { SortTh, EmptyState } from '../components/common.jsx';
import { sortByDir, WORK_DAYS } from '../utils/format.js';

const ALL_DAYS = [...WORK_DAYS, 'Friday', 'Saturday'];
const DAY_ORDER = Object.fromEntries(ALL_DAYS.map((d, i) => [d, i]));

const SHIFT_LABELS = {
  U: 'General / Unshifted (U)',
  M: 'Morning shift (M)',
  D: 'Day shift (D)',
};

function inferShift(startTime, endTime) {
  for (const sh of ['M', 'D', 'U']) {
    for (const p of Object.keys(timeMap[sh])) {
      if (timeMap[sh][p][0] === startTime && timeMap[sh][p][1] === endTime) return sh;
    }
  }
  return 'U';
}

function inferPeriod(startTime, endTime) {
  for (const sh of ['M', 'D', 'U']) {
    for (const p of Object.keys(timeMap[sh])) {
      if (timeMap[sh][p][0] === startTime && timeMap[sh][p][1] === endTime) return p;
    }
  }
  return '1';
}

export default function Routines() {
  const [routines, setRoutines] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [dayFilter, setDayFilter] = useState('ALL');
  const [versionFilter, setVersionFilter] = useState('ALL');
  const [teacherFilter, setTeacherFilter] = useState('ALL');
  const [sort, setSort] = useState({ key: 'day', dir: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  const [modal, setModal] = useState(null);

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [r, t] = await Promise.all([api.routines.list(), api.teachers.list()]);
      setRoutines(r);
      setTeachers(t);
    } catch (e) {
      setError(e.message || 'Failed to load routines');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { setPage(1); }, [search, dayFilter, versionFilter, teacherFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = routines.filter((r) => {
      if (dayFilter !== 'ALL' && r.day !== dayFilter) return false;
      if (versionFilter !== 'ALL' && r.version !== versionFilter) return false;
      if (teacherFilter !== 'ALL' && r.teacherId !== teacherFilter) return false;
      if (q) {
        const t = teacherMap.get(r.teacherId);
        const hay = `${t?.name || ''} ${t?.empId || ''} ${r.teacherName || ''} ${r.className} ${r.section || ''} ${r.subject} ${r.periodLabel || ''} ${r.room || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const getters = {
      day: (r) => DAY_ORDER[r.day] ?? 99,
      startTime: (r) => r.startTime,
      teacher: (r) => teacherMap.get(r.teacherId)?.name || r.teacherName || r.teacherId,
      className: (r) => r.className,
      subject: (r) => r.subject,
      periodLabel: (r) => r.periodLabel || '',
      version: (r) => r.version,
    };
    const sorted = sortByDir(base, sort.key, sort.dir, getters[sort.key] || getters.day);
    // Stable secondary sort for readability
    if (sort.key === 'day' || sort.key === 'startTime') {
      sorted.sort((a, b) => ((DAY_ORDER[a.day] ?? 99) - (DAY_ORDER[b.day] ?? 99)) || a.startTime.localeCompare(b.startTime) || a.className.localeCompare(b.className));
    }
    return sorted;
  }, [routines, search, dayFilter, versionFilter, teacherFilter, sort, teacherMap]);

  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const onSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  };

  const openCreate = () => {
    const firstTeacher = teachers.find((t) => t.active) || teachers[0];
    const [st, et] = timeMap.U['1'];
    setModal({
      mode: 'create',
      id: null,
      error: '',
      saving: false,
      form: {
        teacherId: firstTeacher?.id || '',
        day: 'Sunday',
        version: 'NDMSC',
        shift: 'U',
        period: '1',
        className: '',
        section: '',
        subject: firstTeacher?.subjects?.[0] || '',
        startTime: st,
        endTime: et,
        room: '',
      },
    });
  };

  const openEdit = (r) => {
    setModal({
      mode: 'edit',
      id: r.id,
      error: '',
      saving: false,
      form: {
        teacherId: r.teacherId,
        day: r.day,
        version: r.version || 'NDMSC',
        shift: inferShift(r.startTime, r.endTime),
        period: inferPeriod(r.startTime, r.endTime),
        className: r.className || '',
        section: r.section || '',
        subject: r.subject || '',
        startTime: r.startTime,
        endTime: r.endTime,
        room: r.room || '',
      },
    });
  };

  const updateForm = (patch, { refillTimes = false, teacherChanged = false } = {}) => {
    setModal((m) => {
      if (!m) return m;
      const form = { ...m.form, ...patch };
      if (refillTimes) {
        const pair = timeMap[form.shift]?.[form.period] || ['09:00', '09:40'];
        form.startTime = pair[0];
        form.endTime = pair[1];
      }
      if (teacherChanged) {
        const t = teacherMap.get(form.teacherId);
        if (t?.subjects?.length) form.subject = t.subjects[0];
      }
      return { ...m, form };
    });
  };

  const saveSlot = async () => {
    const { mode, id, form } = modal;
    const payload = {
      teacherId: form.teacherId,
      day: form.day,
      version: form.version.trim(),
      className: form.className.trim(),
      section: form.section.trim(),
      subject: form.subject.trim(),
      periodLabel: `Period ${form.period}`,
      startTime: form.startTime,
      endTime: form.endTime,
      room: form.room.trim(),
    };
    setModal((m) => ({ ...m, saving: true, error: '' }));
    try {
      if (mode === 'create') await api.routines.create(payload);
      else await api.routines.update(id, payload);
      setModal(null);
      await load();
    } catch (e) {
      setModal((m) => ({ ...m, saving: false, error: e.message || 'Could not save routine slot' }));
    }
  };

  const removeSlot = async (r) => {
    if (!window.confirm(`Delete routine slot ${r.day} Period ${r.periodLabel} class ${r.className} (${r.startTime}–${r.endTime})?`)) return;
    try {
      await api.routines.remove(r.id);
      setRoutines((prev) => prev.filter((x) => x.id !== r.id));
    } catch (e) {
      setError(e.message);
    }
  };

  const sortedTeachers = useMemo(
    () => [...teachers].sort((a, b) => (a.active === b.active ? a.name.localeCompare(b.name) : a.active ? -1 : 1)),
    [teachers]
  );

  return (
    <div className="space-y-4">
      {error && (
        <div className="alert-error justify-between">
          <div className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>
          <button type="button" className="text-red-300 hover:text-white" onClick={() => setError('')}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Class routines ({routines.length} slots)</h2>
            <p className="muted mt-0.5 text-xs">NDMSC & JIDSC schedules imported from the workbook. Period times follow the Morning (M), Day (D), and General (U) time maps.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" className="btn-primary" onClick={openCreate} disabled={!teachers.length}>
              <Plus className="h-4 w-4" /> Add slot
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-b border-slate-800 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input className="input !pl-9" placeholder="Search teacher, Emp ID, class, subject…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="input" value={dayFilter} onChange={(e) => setDayFilter(e.target.value)}>
            <option value="ALL">All days</option>
            {ALL_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select className="input" value={versionFilter} onChange={(e) => setVersionFilter(e.target.value)}>
            <option value="ALL">All versions (NDMSC & JIDSC)</option>
            <option value="NDMSC">NDMSC</option>
            <option value="JIDSC">JIDSC</option>
          </select>
          <select className="input" value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)}>
            <option value="ALL">All teachers</option>
            {sortedTeachers.map((t) => <option key={t.id} value={t.id}>{t.empId ? `${t.empId} · ` : ''}{t.name}</option>)}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <SortTh label="Teacher" sortKey="teacher" sort={sort} onSort={onSort} />
                <SortTh label="Version" sortKey="version" sort={sort} onSort={onSort} />
                <SortTh label="Day" sortKey="day" sort={sort} onSort={onSort} />
                <SortTh label="Period" sortKey="periodLabel" sort={sort} onSort={onSort} />
                <SortTh label="Class" sortKey="className" sort={sort} onSort={onSort} />
                <SortTh label="Subject" sortKey="subject" sort={sort} onSort={onSort} />
                <SortTh label="Time" sortKey="startTime" sort={sort} onSort={onSort} />
                <th className="table-th">Room</th>
                <th className="table-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.length === 0 ? (
                <EmptyState colSpan={9} title={loading ? 'Loading routines…' : 'No routine slots found'} />
              ) : paged.map((r) => {
                const t = teacherMap.get(r.teacherId);
                return (
                  <tr key={r.id}>
                    <td className="table-td">
                      <div className="font-semibold text-slate-100">{t?.name || r.teacherName || r.teacherId}</div>
                      {t?.empId && <div className="font-mono text-[11px] text-slate-500">Emp ID {t.empId}</div>}
                    </td>
                    <td className="table-td">
                      <span className={`badge ${r.version === 'NDMSC' ? 'bg-blue-950/60 text-blue-300 ring-1 ring-inset ring-blue-800/40' : 'bg-violet-950/60 text-violet-300 ring-1 ring-inset ring-violet-800/40'}`}>
                        {r.version}
                      </span>
                    </td>
                    <td className="table-td text-xs font-medium">{r.day}</td>
                    <td className="table-td text-xs text-slate-400">{r.periodLabel || '—'}</td>
                    <td className="table-td font-semibold text-slate-100">{r.className}{r.section ? ` · ${r.section}` : ''}</td>
                    <td className="table-td text-xs">{r.subject}</td>
                    <td className="table-td font-mono text-xs text-slate-200">{r.startTime}–{r.endTime}</td>
                    <td className="table-td text-xs text-slate-400">{r.room || '—'}</td>
                    <td className="table-td">
                      <div className="flex items-center justify-end gap-1">
                        <button type="button" className="icon-btn" title="Edit slot" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" className="icon-btn hover:!text-red-300" title="Delete slot" onClick={() => removeSlot(r)}><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} pageSizeOptions={[30, 60, 120, 250]} />
      </div>

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? 'Add routine slot' : 'Edit routine slot'}
        subtitle="Selecting a shift and period fills its bell times automatically — you can still adjust times manually."
        footer={modal && (
          <>
            <button type="button" className="btn-secondary" onClick={() => setModal(null)} disabled={modal.saving}>Cancel</button>
            <button type="button" className="btn-primary" onClick={saveSlot} disabled={modal.saving}>{modal.saving ? 'Saving…' : 'Save slot'}</button>
          </>
        )}
      >
        {modal && (
          <div className="space-y-4">
            {modal.error && <div className="alert-error">{modal.error}</div>}
            <div>
              <label className="label">Teacher *</label>
              <select className="input" value={modal.form.teacherId} onChange={(e) => updateForm({ teacherId: e.target.value }, { teacherChanged: true })}>
                {sortedTeachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.empId ? `${t.empId} · ` : ''}{t.name}{!t.active ? ' (inactive)' : ''}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <label className="label">Day *</label>
                <select className="input" value={modal.form.day} onChange={(e) => updateForm({ day: e.target.value })}>
                  {ALL_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Version *</label>
                <select className="input" value={modal.form.version} onChange={(e) => updateForm({ version: e.target.value })}>
                  <option value="NDMSC">NDMSC</option>
                  <option value="JIDSC">JIDSC</option>
                </select>
              </div>
              <div>
                <label className="label">Shift</label>
                <select className="input" value={modal.form.shift} onChange={(e) => updateForm({ shift: e.target.value }, { refillTimes: true })}>
                  {Object.entries(SHIFT_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Period</label>
                <select className="input" value={modal.form.period} onChange={(e) => updateForm({ period: e.target.value }, { refillTimes: true })}>
                  {[1, 2, 3, 4, 5, 6, 7].map((p) => <option key={p} value={String(p)}>Period {p}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Start time *</label>
                <input type="time" className="input" value={modal.form.startTime} onChange={(e) => updateForm({ startTime: e.target.value })} />
              </div>
              <div>
                <label className="label">End time *</label>
                <input type="time" className="input" value={modal.form.endTime} onChange={(e) => updateForm({ endTime: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="label">Class *</label>
                <input className="input" placeholder="e.g. 7A, 10B, 3AB" value={modal.form.className} onChange={(e) => updateForm({ className: e.target.value })} />
              </div>
              <div>
                <label className="label">Section (optional)</label>
                <input className="input" value={modal.form.section} onChange={(e) => updateForm({ section: e.target.value })} />
              </div>
              <div>
                <label className="label">Subject *</label>
                <input className="input" list="routine-subjects" value={modal.form.subject} onChange={(e) => updateForm({ subject: e.target.value })} />
                <datalist id="routine-subjects">
                  {[...new Set(teachers.flatMap((t) => t.subjects || []))].sort().map((s) => <option key={s} value={s} />)}
                </datalist>
              </div>
            </div>
            <div>
              <label className="label">Room (optional)</label>
              <input className="input" value={modal.form.room} onChange={(e) => updateForm({ room: e.target.value })} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
