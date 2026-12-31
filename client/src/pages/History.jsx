import React, { useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, CalendarX2, AlertCircle } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import StatusBadge from '../components/StatusBadge.jsx';
import Pagination from '../components/Pagination.jsx';
import { SortTh, EmptyState } from '../components/common.jsx';
import { formatDateLabel, formatDateTime, sortByDir, DAY_FROM_DATE } from '../utils/format.js';

export default function History({ date }) {
  const [items, setItems] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filterDate, setFilterDate] = useState(date || '');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ key: 'date', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => { setFilterDate(date || ''); }, [date]);
  useEffect(() => { setPage(1); }, [filterDate, statusFilter, search, sort]);

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [a, t] = await Promise.all([api.assignments.list(), api.teachers.list()]);
      setItems(a);
      setTeachers(t);
    } catch (e) {
      setError(e.message || 'Failed to load assignment history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const onSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = items.filter((a) => {
      if (filterDate && a.date !== filterDate) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (q) {
        const at = teacherMap.get(a.absentTeacherId);
        const pt = a.proxyTeacherId ? teacherMap.get(a.proxyTeacherId) : null;
        const hay = `${a.absentTeacherName} ${at?.empId || ''} ${a.proxyTeacherName || ''} ${pt?.empId || ''} ${a.className} ${a.subject} ${a.note || ''} ${a.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const getters = {
      date: (a) => `${a.date}T${a.startTime || ''}`,
      absentTeacherName: (a) => a.absentTeacherName || '',
      proxyTeacherName: (a) => a.proxyTeacherName || '',
      className: (a) => a.className || '',
      subject: (a) => a.subject || '',
      status: (a) => a.status || '',
      startTime: (a) => a.startTime || '',
    };
    return sortByDir(base, sort.key, sort.dir, getters[sort.key]);
  }, [items, filterDate, statusFilter, search, sort, teacherMap]);

  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  const activeCount = filtered.filter((a) => a.status !== 'CANCELLED').length;

  return (
    <div className="space-y-4">
      {error && (
        <div className="alert-error"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Assignment history</h2>
            <p className="muted mt-0.5 text-xs">Complete audit trail of proxy assignments. Cancelled rows are retained for reference and excluded from proxy totals.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-b border-slate-800 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input className="input !pl-9" placeholder="Search teacher, Emp ID, class, note…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <input type="date" className="input" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} />
            {filterDate && (
              <button type="button" className="btn-secondary shrink-0 !px-2.5" title="Show all dates" onClick={() => setFilterDate('')}>
                <CalendarX2 className="h-4 w-4" />
              </button>
            )}
          </div>
          <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All statuses</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="APPROVED">Approved</option>
            <option value="UNASSIGNED">Unassigned</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/40 px-3 text-xs text-slate-400">
            <span><strong className="text-slate-200">{filtered.length}</strong> rows</span>
            <span><strong className="text-emerald-300">{activeCount}</strong> active</span>
            <button type="button" className="font-semibold text-blue-400 hover:underline" onClick={() => { setFilterDate(''); setStatusFilter('ALL'); setSearch(''); }}>
              Reset filters
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <SortTh label="Date" sortKey="date" sort={sort} onSort={onSort} />
                <SortTh label="Absent teacher" sortKey="absentTeacherName" sort={sort} onSort={onSort} />
                <SortTh label="Class" sortKey="className" sort={sort} onSort={onSort} />
                <SortTh label="Subject" sortKey="subject" sort={sort} onSort={onSort} />
                <SortTh label="Time" sortKey="startTime" sort={sort} onSort={onSort} />
                <SortTh label="Proxy teacher" sortKey="proxyTeacherName" sort={sort} onSort={onSort} />
                <SortTh label="Status" sortKey="status" sort={sort} onSort={onSort} />
                <th className="table-th">Note</th>
                <th className="table-th">Updated</th>
              </tr>
            </thead>
            <tbody>
              {paged.length === 0 ? (
                <EmptyState colSpan={9} title={loading ? 'Loading history…' : 'No assignments match these filters'} description={filterDate ? `No records for ${formatDateLabel(filterDate)}. Click “Reset filters” to see all dates.` : 'Try clearing the search box.'} />
              ) : paged.map((a) => {
                const at = teacherMap.get(a.absentTeacherId);
                const pt = a.proxyTeacherId ? teacherMap.get(a.proxyTeacherId) : null;
                return (
                  <tr key={a.id} className={a.status === 'CANCELLED' ? 'opacity-60' : ''}>
                    <td className="table-td">
                      <div className="text-xs font-semibold text-slate-200">{formatDateLabel(a.date)}</div>
                      <div className="text-[11px] text-slate-500">{DAY_FROM_DATE(a.date)?.slice(0, 3)}</div>
                    </td>
                    <td className="table-td">
                      <div className="text-xs font-medium text-slate-200">{a.absentTeacherName}</div>
                      {at?.empId && <div className="font-mono text-[10px] text-slate-500">{at.empId}</div>}
                    </td>
                    <td className="table-td">
                      <span className="font-semibold text-slate-100">{a.className}</span>
                      {a.version && <span className="ml-1.5 text-[10px] text-slate-500">{a.version}</span>}
                    </td>
                    <td className="table-td text-xs">{a.subject}</td>
                    <td className="table-td font-mono text-xs text-slate-300">{a.startTime}–{a.endTime}</td>
                    <td className="table-td">
                      {a.proxyTeacherId ? (
                        <>
                          <div className="text-xs font-semibold text-slate-100">{a.proxyTeacherName || pt?.name}</div>
                          {pt?.empId && <div className="font-mono text-[10px] text-slate-500">{pt.empId}</div>}
                        </>
                      ) : <span className="text-xs text-amber-300">—</span>}
                    </td>
                    <td className="table-td"><StatusBadge status={a.status} /></td>
                    <td className="table-td max-w-[180px] truncate text-xs text-slate-400" title={a.note || ''}>{a.note || '—'}</td>
                    <td className="table-td whitespace-nowrap text-[11px] text-slate-500">{formatDateTime(a.updatedAt || a.generatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} pageSizeOptions={[25, 50, 100, 200]} />
      </div>
    </div>
  );
}
