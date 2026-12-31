import React, { useEffect, useMemo, useState } from 'react';
import {
  Users, UserX, ClipboardCheck, CheckCircle2, AlertCircle, Clock,
  RefreshCw, ArrowRight, Trophy, Search, CalendarDays,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { StatCard, SortTh, EmptyState, LoadBar } from '../components/common.jsx';
import Pagination from '../components/Pagination.jsx';
import { formatDateLabel, sortByDir, DAY_FROM_DATE } from '../utils/format.js';

export default function Dashboard({ date, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ key: 'proxyToday', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const d = await api.dashboard.daily(date);
      setData(d);
    } catch (e) {
      setError(e.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [search, date, sort.key, sort.dir]);

  const onSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
  };

  const day = data?.day || DAY_FROM_DATE(date);
  const isWeekend = day === 'Friday' || day === 'Saturday';

  const workloads = useMemo(() => {
    const list = (data?.workloads || []).filter((w) => w.active !== false);
    const q = search.trim().toLowerCase();
    const filtered = q
      ? list.filter((w) => `${w.name} ${w.empId} ${w.position}`.toLowerCase().includes(q))
      : list;
    const getters = {
      empId: (w) => (w.empId ? w.empId : '\uffff'),
      name: (w) => w.name,
      regular: (w) => w.regular,
      proxy: (w) => w.proxy,
      total: (w) => w.total,
      proxyTotal: (w) => w.proxyTotal,
    };
    return sortByDir(filtered, sort.key, sort.dir, getters[sort.key]);
  }, [data, search, sort]);

  const paged = workloads.slice((page - 1) * pageSize, page * pageSize);

  const leaders = useMemo(() => {
    return [...(data?.workloads || [])]
      .filter((w) => w.proxyTotal > 0)
      .sort((a, b) => b.proxyToday - a.proxyToday || b.proxyTotal - a.proxyTotal || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [data]);

  return (
    <div className="space-y-5">
      {/* Hero / date bar */}
      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/15 text-blue-400 ring-1 ring-inset ring-blue-500/20">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-100 sm:text-xl">
              {day} · {formatDateLabel(date)}
            </h2>
            <p className="text-xs text-slate-400">
              {isWeekend
                ? 'Weekend — regular classes run Sunday to Thursday. Proxy assignments can still be recorded.'
                : `${data?.todayRoutineCount ?? 0} regular class slots scheduled today across NDMSC and JIDSC.`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" className="btn-secondary" onClick={() => onNavigate?.('absences')}>
            <UserX className="h-4 w-4" /> Mark absences
          </button>
          <button type="button" className="btn-primary" onClick={() => onNavigate?.('assignments')}>
            Review proxies <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard icon={Users} label="Active teachers" value={data?.activeTeachers ?? '—'} sub={`of ${data?.totalTeachers ?? '—'} total`} tone="blue" onClick={() => onNavigate?.('teachers')} />
        <StatCard icon={UserX} label="Absent on date" value={data?.absentTeachers ?? '—'} sub={formatDateLabel(date)} tone="rose" onClick={() => onNavigate?.('absences')} />
        <StatCard icon={ClipboardCheck} label="Active proxies" value={data?.assignments ?? '—'} sub={`${data?.totalAssignments ?? 0} incl. cancelled`} tone="violet" onClick={() => onNavigate?.('assignments')} />
        <StatCard icon={CheckCircle2} label="Approved" value={data?.byStatus?.APPROVED ?? 0} sub="Confirmed cover" tone="emerald" onClick={() => onNavigate?.('assignments')} />
        <StatCard icon={Clock} label="Awaiting approval" value={data?.byStatus?.ASSIGNED ?? 0} sub="Assigned, not yet approved" tone="blue" onClick={() => onNavigate?.('assignments')} />
        <StatCard icon={AlertCircle} label="Unassigned" value={data?.byStatus?.UNASSIGNED ?? 0} sub="Need manual proxy pick" tone="amber" onClick={() => onNavigate?.('assignments')} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Teacher workload table */}
        <div className="card overflow-hidden xl:col-span-2">
          <div className="card-header">
            <div>
              <h3 className="section-title">Teacher workload on {formatDateLabel(date)}</h3>
              <p className="muted mt-0.5 text-xs">Proxy today and all-time totals count non-cancelled assigned/approved rows only.</p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                className="input !py-1.5 !pl-8 text-xs"
                placeholder="Search name, Emp ID, position…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <SortTh label="Emp ID" sortKey="empId" sort={sort} onSort={onSort} />
                  <SortTh label="Teacher" sortKey="name" sort={sort} onSort={onSort} />
                  <SortTh label="Regular" sortKey="regular" sort={sort} onSort={onSort} align="center" />
                  <SortTh label="Proxy today" sortKey="proxy" sort={sort} onSort={onSort} align="center" />
                  <SortTh label="Load today" sortKey="total" sort={sort} onSort={onSort} />
                  <SortTh label="Total proxies" sortKey="proxyTotal" sort={sort} onSort={onSort} align="right" />
                </tr>
              </thead>
              <tbody>
                {paged.length === 0 ? (
                  <EmptyState colSpan={6} title={loading ? 'Loading workloads…' : 'No teachers match'} />
                ) : paged.map((w) => (
                  <tr key={w.teacherId}>
                    <td className="table-td font-mono text-xs text-slate-400">{w.empId || '—'}</td>
                    <td className="table-td">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-100">{w.name}</span>
                        {w.absent && <span className="badge bg-rose-950/60 text-rose-300 ring-1 ring-inset ring-rose-800/40">Absent</span>}
                      </div>
                      {w.position && <div className="text-[11px] text-slate-500">{w.position}</div>}
                    </td>
                    <td className="table-td text-center tabular-nums">{w.regular}</td>
                    <td className="table-td text-center">
                      <span className={`font-bold tabular-nums ${w.proxy > 0 ? 'text-blue-300' : 'text-slate-500'}`}>{w.proxy}</span>
                    </td>
                    <td className="table-td"><LoadBar value={w.total} max={w.maxDailyClasses} /></td>
                    <td className="table-td text-right font-semibold tabular-nums text-slate-100">{w.proxyTotal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={pageSize} total={workloads.length} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} />
        </div>

        {/* Side cards */}
        <div className="space-y-5">
          <div className="card overflow-hidden">
            <div className="card-header !px-4 !py-3.5">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-400" />
                <h3 className="section-title text-base">Top proxy contributors</h3>
              </div>
            </div>
            <div className="divide-y divide-slate-800/70">
              {leaders.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500">No proxies assigned yet. Generate and save proxies to see contributors.</p>
              ) : leaders.map((w, i) => (
                <div key={w.teacherId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${i < 3 ? 'bg-blue-600/20 text-blue-300' : 'bg-slate-800 text-slate-400'}`}>
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-200">{w.name}</p>
                      <p className="text-[11px] text-slate-500">{w.empId ? `Emp ID ${w.empId}` : 'Routine teacher'}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-xs">
                    <span className="font-bold text-blue-300">{w.proxyToday}</span>
                    <span className="text-slate-500"> today · </span>
                    <span className="font-semibold text-slate-200">{w.proxyTotal}</span>
                    <span className="text-slate-500"> total</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="card-header !px-4 !py-3.5">
              <h3 className="section-title text-base">Absences on {formatDateLabel(date)}</h3>
              <span className="badge bg-rose-950/60 text-rose-300">{data?.absentTeachers ?? 0}</span>
            </div>
            <div className="max-h-80 divide-y divide-slate-800/70 overflow-y-auto">
              {(data?.absentList || []).length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500">No teachers marked absent on this date.</p>
              ) : data.absentList.map((a) => (
                <div key={a.id || a.teacherId} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-200">{a.teacherName}</span>
                    {a.empId && <span className="font-mono text-[11px] text-slate-500">{a.empId}</span>}
                  </div>
                  {a.reason && <p className="mt-0.5 text-[11px] text-slate-400">{a.reason}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
