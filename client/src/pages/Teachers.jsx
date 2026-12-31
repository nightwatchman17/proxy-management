import React, { useEffect, useMemo, useState } from 'react';
import {
  Search, UserPlus, Eye, Pencil, Trash2, Power, PowerOff,
  RefreshCw, AlertCircle, X,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import Modal from '../components/Modal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import Pagination from '../components/Pagination.jsx';
import { SortTh, EmptyState, LoadBar } from '../components/common.jsx';
import { formatDateLabel, sortByDir, WORK_DAYS } from '../utils/format.js';

const emptyForm = {
  empId: '', name: '', position: '', subjectsText: '',
  maxDailyClasses: '', phone: '', email: '', active: true,
};

export default function Teachers({ date }) {
  const [stats, setStats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('active');
  const [sort, setSort] = useState({ key: 'empId', dir: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [editModal, setEditModal] = useState(null); // { mode: 'create'|'edit', id?, form, error, saving }
  const [detail, setDetail] = useState(null); // { teacher, routines, proxies, loading }

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await api.teachers.withStats(date);
      setStats(rows);
    } catch (e) {
      setError(e.message || 'Failed to load teachers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [search, positionFilter, subjectFilter, statusFilter, date]);

  const positions = useMemo(() => {
    const set = new Set(stats.map((t) => t.position).filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [stats]);

  const allSubjects = useMemo(() => {
    const set = new Set();
    for (const t of stats) for (const s of t.subjects || []) set.add(s);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [stats]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = stats.filter((t) => {
      if (statusFilter === 'active' && !t.active) return false;
      if (statusFilter === 'inactive' && t.active) return false;
      if (positionFilter !== 'ALL' && (t.position || '') !== positionFilter) return false;
      if (subjectFilter !== 'ALL' && !(t.subjects || []).includes(subjectFilter)) return false;
      if (q) {
        const hay = `${t.name} ${t.empId} ${t.position} ${(t.subjects || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const getters = {
      empId: (t) => (t.empId ? t.empId : '\uffff'),
      name: (t) => t.name,
      position: (t) => t.position || '\uffff',
      regularToday: (t) => t.regularToday,
      proxyToday: (t) => t.proxyToday,
      proxyTotal: (t) => t.proxyTotal,
      totalToday: (t) => t.totalToday,
    };
    return sortByDir(base, sort.key, sort.dir, getters[sort.key]);
  }, [stats, search, statusFilter, positionFilter, subjectFilter, sort]);

  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  const activeCount = useMemo(() => stats.filter((t) => t.active).length, [stats]);

  const onSort = (key) => {
    setSort((s) => (s.key === key
      ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: ['proxyToday', 'proxyTotal', 'totalToday'].includes(key) ? 'desc' : 'asc' }));
  };

  const openCreate = () => setEditModal({ mode: 'create', form: { ...emptyForm }, error: '', saving: false });
  const openEdit = (t) => setEditModal({
    mode: 'edit',
    id: t.id,
    form: {
      empId: t.empId || '',
      name: t.name || '',
      position: t.position || '',
      subjectsText: (t.subjects || []).join(', '),
      maxDailyClasses: t.maxDailyClassesOverride !== undefined
        ? (t.maxDailyClassesOverride ?? '')
        : (t.maxDailyClasses ?? ''),
      phone: t.phone || '',
      email: t.email || '',
      active: t.active !== false,
    },
    error: '',
    saving: false,
  });

  const saveTeacher = async () => {
    const { mode, id, form } = editModal;
    if (!form.name.trim()) {
      setEditModal((m) => ({ ...m, error: 'Teacher name is required.' }));
      return;
    }
    setEditModal((m) => ({ ...m, saving: true, error: '' }));
    const payload = {
      empId: form.empId.trim(),
      name: form.name.trim(),
      position: form.position.trim(),
      subjects: form.subjectsText.split(',').map((s) => s.trim()).filter(Boolean),
      maxDailyClasses: form.maxDailyClasses === '' || form.maxDailyClasses === null ? null : Number(form.maxDailyClasses),
      phone: form.phone.trim(),
      email: form.email.trim(),
      active: Boolean(form.active),
    };
    try {
      if (mode === 'create') await api.teachers.create(payload);
      else await api.teachers.update(id, payload);
      setEditModal(null);
      await load();
      setNotice(mode === 'create' ? 'Teacher added.' : 'Teacher updated.');
    } catch (e) {
      setEditModal((m) => ({ ...m, saving: false, error: e.message || 'Could not save teacher' }));
    }
  };

  const toggleActive = async (t) => {
    try {
      await api.teachers.update(t.id, { active: !t.active });
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const removeTeacher = async (t) => {
    if (!window.confirm(`Delete ${t.name}${t.empId ? ` (Emp ID ${t.empId})` : ''}?\n\nHistorical proxy records already saved are kept, but this teacher will no longer appear in the teacher list. Consider deactivating instead.`)) return;
    try {
      await api.teachers.remove(t.id);
      await load();
      setNotice(`Removed ${t.name} from the teacher list.`);
    } catch (e) {
      setError(e.message);
    }
  };

  const openDetail = async (t) => {
    setDetail({ teacher: t, routines: [], proxies: [], loading: true });
    try {
      const [allR, allA] = await Promise.all([
        api.routines.list({ teacherId: t.id }),
        api.assignments.list({}),
      ]);
      const dayOrder = Object.fromEntries(WORK_DAYS.map((d, i) => [d, i]));
      const tr = allR
        .filter((r) => r.teacherId === t.id)
        .sort((a, b) => (dayOrder[a.day] ?? 9) - (dayOrder[b.day] ?? 9) || a.startTime.localeCompare(b.startTime));
      const proxies = allA
        .filter((a) => a.proxyTeacherId === t.id)
        .sort((a, b) => b.date.localeCompare(a.date) || a.startTime.localeCompare(b.startTime));
      setDetail({ teacher: t, routines: tr, proxies, loading: false });
    } catch (e) {
      setDetail((d) => ({ ...d, loading: false, error: e.message }));
    }
  };

  const dayName = stats.length && date ? new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) : '';

  return (
    <div className="space-y-4">
      {error && (
        <div className="alert-error justify-between">
          <div className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>
          <button type="button" className="text-red-300 hover:text-white" onClick={() => setError('')}><X className="h-4 w-4" /></button>
        </div>
      )}
      {notice && (
        <div className="alert-success flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" className="text-xs underline" onClick={() => setNotice('')}>Dismiss</button>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Teachers ({activeCount} active · {stats.length} total)</h2>
            <p className="muted mt-0.5 text-xs">
              89 LELLC listed teachers (with Emp IDs) plus routine-only teachers. Proxy counts on <span className="font-semibold text-slate-200">{dayName}, {formatDateLabel(date)}</span> update from saved assignments only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" className="btn-primary" onClick={openCreate}>
              <UserPlus className="h-4 w-4" /> Add teacher
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-800 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              className="input !pl-9"
              placeholder="Search name, Emp ID, subject…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="input" value={positionFilter} onChange={(e) => setPositionFilter(e.target.value)}>
            <option value="ALL">All positions</option>
            <option value="">No position listed</option>
            {positions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className="input" value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)}>
            <option value="ALL">All subjects</option>
            {allSubjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="active">Active teachers</option>
            <option value="all">All statuses</option>
            <option value="inactive">Inactive / archived</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <SortTh label="Emp ID" sortKey="empId" sort={sort} onSort={onSort} />
                <SortTh label="Name" sortKey="name" sort={sort} onSort={onSort} />
                <SortTh label="Position" sortKey="position" sort={sort} onSort={onSort} />
                <th className="table-th">Subjects</th>
                <th className="table-th">Status</th>
                <SortTh label="Regular today" sortKey="regularToday" sort={sort} onSort={onSort} align="center" />
                <SortTh label="Proxy today" sortKey="proxyToday" sort={sort} onSort={onSort} align="center" />
                <SortTh label="Total proxy" sortKey="proxyTotal" sort={sort} onSort={onSort} align="center" />
                <SortTh label="Load vs limit" sortKey="totalToday" sort={sort} onSort={onSort} />
                <th className="table-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.length === 0 ? (
                <EmptyState colSpan={10} title={loading ? 'Loading teachers…' : 'No teachers found'} description="Try clearing the search or switching filters." />
              ) : paged.map((t) => (
                <tr key={t.id} className={!t.active ? 'opacity-60' : ''}>
                  <td className="table-td font-mono text-xs font-semibold text-slate-200">{t.empId || <span className="font-sans text-slate-500">—</span>}</td>
                  <td className="table-td">
                    <button type="button" onClick={() => openDetail(t)} className="text-left font-semibold text-slate-100 hover:text-blue-300">
                      {t.name}
                    </button>
                    {!t.empId && <div className="text-[10px] text-slate-500">From routine sheet</div>}
                  </td>
                  <td className="table-td text-xs text-slate-300">{t.position || '—'}</td>
                  <td className="table-td">
                    <div className="flex max-w-[190px] flex-wrap gap-1" title={(t.subjects || []).join(', ')}>
                      {(t.subjects || []).slice(0, 2).map((s) => (
                        <span key={s} className="badge bg-slate-800 text-slate-300 ring-1 ring-inset ring-slate-700">{s}</span>
                      ))}
                      {(t.subjects || []).length > 2 && (
                        <span className="badge bg-slate-800/60 text-slate-400">+{t.subjects.length - 2}</span>
                      )}
                      {!(t.subjects || []).length && <span className="text-xs text-slate-500">—</span>}
                    </div>
                  </td>
                  <td className="table-td">
                    {t.active
                      ? <span className="badge bg-emerald-950/50 text-emerald-300 ring-1 ring-inset ring-emerald-800/40">Active</span>
                      : <span className="badge bg-slate-800 text-slate-400">Inactive</span>}
                  </td>
                  <td className="table-td text-center">
                    <span className="font-semibold tabular-nums text-slate-200">{t.regularToday}</span>
                    <div className="text-[10px] text-slate-500">{t.weeklyRegular} / week</div>
                  </td>
                  <td className="table-td text-center">
                    <span className={`text-base font-bold tabular-nums ${t.proxyToday > 0 ? 'text-blue-300' : 'text-slate-500'}`}>{t.proxyToday}</span>
                  </td>
                  <td className="table-td text-center">
                    <span className={`font-bold tabular-nums ${t.proxyTotal > 0 ? 'text-slate-100' : 'text-slate-500'}`}>{t.proxyTotal}</span>
                  </td>
                  <td className="table-td">
                    <LoadBar value={t.totalToday} max={t.maxDailyClasses} />
                    {t.absentToday && <div className="mt-0.5 text-[10px] font-medium text-rose-400">Marked absent</div>}
                  </td>
                  <td className="table-td">
                    <div className="flex items-center justify-end gap-1">
                      <button type="button" className="icon-btn" title="View profile & routine" onClick={() => openDetail(t)}><Eye className="h-3.5 w-3.5" /></button>
                      <button type="button" className="icon-btn" title="Edit teacher" onClick={() => openEdit(t)}><Pencil className="h-3.5 w-3.5" /></button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t.active ? 'Deactivate teacher (excluded from proxy pool)' : 'Activate teacher'}
                        onClick={() => toggleActive(t)}
                      >
                        {t.active ? <PowerOff className="h-3.5 w-3.5 text-amber-400" /> : <Power className="h-3.5 w-3.5 text-emerald-400" />}
                      </button>
                      <button type="button" className="icon-btn hover:!text-red-300" title="Delete teacher" onClick={() => removeTeacher(t)}><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} pageSizeOptions={[25, 50, 100, 200]} />
      </div>

      {/* Add / Edit modal */}
      <Modal
        open={Boolean(editModal)}
        onClose={() => setEditModal(null)}
        title={editModal?.mode === 'create' ? 'Add teacher' : 'Edit teacher'}
        subtitle="Emp IDs must be unique. Leave Emp ID blank only for non-listed teachers."
        footer={editModal && (
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditModal(null)} disabled={editModal.saving}>Cancel</button>
            <button type="button" className="btn-primary" onClick={saveTeacher} disabled={editModal.saving}>
              {editModal.saving ? 'Saving…' : 'Save teacher'}
            </button>
          </>
        )}
      >
        {editModal && (
          <div className="space-y-4">
            {editModal.error && <div className="alert-error">{editModal.error}</div>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="label">Employee ID</label>
                <input className="input" placeholder="e.g. 10136" value={editModal.form.empId} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, empId: e.target.value } })} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Full name *</label>
                <input className="input" placeholder="Teacher name" value={editModal.form.name} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, name: e.target.value } })} />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Position</label>
                <input className="input" list="teacher-positions" placeholder="Class Teacher, Subject Teacher…" value={editModal.form.position} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, position: e.target.value } })} />
                <datalist id="teacher-positions">
                  {positions.map((p) => <option key={p} value={p} />)}
                </datalist>
              </div>
              <div>
                <label className="label">Max daily classes (blank = default 5)</label>
                <input type="number" min="1" max="20" className="input" placeholder="5" value={editModal.form.maxDailyClasses} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, maxDailyClasses: e.target.value } })} />
              </div>
            </div>
            <div>
              <label className="label">Subjects (comma separated)</label>
              <input className="input" placeholder="Math, Physics, ICT" value={editModal.form.subjectsText} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, subjectsText: e.target.value } })} />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Phone</label>
                <input className="input" value={editModal.form.phone} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, phone: e.target.value } })} />
              </div>
              <div>
                <label className="label">Email</label>
                <input type="email" className="input" value={editModal.form.email} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, email: e.target.value } })} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={editModal.form.active} onChange={(e) => setEditModal({ ...editModal, form: { ...editModal.form, active: e.target.checked } })} className="h-4 w-4 rounded border-slate-600 bg-slate-800" />
              Active (eligible to receive proxy classes)
            </label>
          </div>
        )}
      </Modal>

      {/* Detail modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.teacher?.name || 'Teacher details'}
        subtitle={detail?.teacher ? `${detail.teacher.empId ? `Emp ID ${detail.teacher.empId} · ` : ''}${detail.teacher.position || 'Position not listed'}` : ''}
        size="xl"
      >
        {detail && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {detail.teacher.active
                ? <span className="badge bg-emerald-950/50 text-emerald-300 ring-1 ring-inset ring-emerald-800/40">Active</span>
                : <span className="badge bg-slate-800 text-slate-400">Inactive</span>}
              {(detail.teacher.subjects || []).map((s) => (
                <span key={s} className="badge bg-blue-950/50 text-blue-200 ring-1 ring-inset ring-blue-800/40">{s}</span>
              ))}
              {(detail.teacher.phone || detail.teacher.email) && (
                <span className="ml-auto text-xs text-slate-400">{[detail.teacher.phone, detail.teacher.email].filter(Boolean).join(' · ')}</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Regular on {dayName.slice(0, 3)}</p>
                <p className="mt-1 text-xl font-bold text-slate-100">{detail.teacher.regularToday ?? '—'}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Proxy on date</p>
                <p className="mt-1 text-xl font-bold text-blue-300">{detail.teacher.proxyToday ?? '—'}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Total load on date</p>
                <p className="mt-1 text-xl font-bold text-slate-100">{detail.teacher.totalToday ?? '—'} <span className="text-xs font-normal text-slate-500">/ {detail.teacher.maxDailyClasses}</span></p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Total proxies</p>
                <p className="mt-1 text-xl font-bold text-slate-100">{detail.teacher.proxyTotal ?? '—'}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <p className="text-[11px] uppercase text-slate-500">Weekly slots</p>
                <p className="mt-1 text-xl font-bold text-slate-100">{detail.routines.length}</p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-200">Weekly routine ({detail.routines.length} slots)</h4>
              {detail.loading ? (
                <p className="text-xs text-slate-400">Loading routine…</p>
              ) : detail.routines.length === 0 ? (
                <p className="rounded-lg border border-slate-800 bg-slate-950/40 px-4 py-3 text-xs text-slate-400">
                  This teacher has no routine slots in the imported workbook.
                </p>
              ) : (
                <div className="max-h-72 overflow-auto rounded-lg border border-slate-800">
                  <table className="data-table">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <th className="table-th">Day</th>
                        <th className="table-th">Period</th>
                        <th className="table-th">Time</th>
                        <th className="table-th">Version</th>
                        <th className="table-th">Class</th>
                        <th className="table-th">Subject</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.routines.map((r) => (
                        <tr key={r.id}>
                          <td className="table-td">{r.day.slice(0, 3)}</td>
                          <td className="table-td text-xs">{r.periodLabel}</td>
                          <td className="table-td font-mono text-xs">{r.startTime}–{r.endTime}</td>
                          <td className="table-td"><span className="badge bg-slate-800 text-slate-300">{r.version}</span></td>
                          <td className="table-td font-semibold text-slate-100">{r.className}{r.section ? `-${r.section}` : ''}</td>
                          <td className="table-td text-xs">{r.subject}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-200">Proxy history ({detail.proxies.filter((p) => p.status !== 'CANCELLED').length} active, {detail.proxies.length} total)</h4>
              {detail.loading ? (
                <p className="text-xs text-slate-400">Loading proxy history…</p>
              ) : detail.proxies.length === 0 ? (
                <p className="text-xs text-slate-500">No proxy classes covered yet.</p>
              ) : (
                <div className="max-h-64 overflow-auto rounded-lg border border-slate-800">
                  <table className="data-table">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <th className="table-th">Date</th>
                        <th className="table-th">Class</th>
                        <th className="table-th">Time</th>
                        <th className="table-th">Subject</th>
                        <th className="table-th">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.proxies.slice(0, 25).map((p) => (
                        <tr key={p.id} className={p.status === 'CANCELLED' ? 'opacity-50' : ''}>
                          <td className="table-td text-xs">{formatDateLabel(p.date)}</td>
                          <td className="table-td font-semibold text-slate-100">{p.className}</td>
                          <td className="table-td font-mono text-xs">{p.startTime}–{p.endTime}</td>
                          <td className="table-td text-xs">{p.subject}</td>
                          <td className="table-td"><StatusBadge status={p.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
