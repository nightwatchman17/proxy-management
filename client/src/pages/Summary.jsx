import React, { useEffect, useMemo, useState } from 'react';
import {
  Users, TrendingUp, CalendarClock, Clock3, UserX, RefreshCw, AlertCircle, X,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { computeSummaryStats } from '../services/domain.js';
import { formatDateLabel, sortByDir } from '../utils/format.js';

export default function Summary({ date }) {
  const [teachers, setTeachers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [absences, setAbsences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sort, setSort] = useState({ key: 'proxyTotal', dir: 'desc' });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [t, a, ab] = await Promise.all([
        api.teachers.list(),
        api.assignments.list(),
        api.absences.list(),
      ]);
      setTeachers(t);
      setAssignments(a);
      setAbsences(ab);
    } catch (e) {
      setError(e.message || 'Failed to load summary data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => computeSummaryStats({ teachers, assignments, absences, date }), [teachers, assignments, absences, date]);

  const filtered = useMemo(() => {
    const getters = {
      empId: (r) => r.empId || '\uffff',
      name: (r) => r.name,
      position: (r) => r.position || '\uffff',
      proxyTotal: (r) => r.proxyTotal,
      proxyToday: (r) => r.proxyToday,
      earlyLeaveToday: (r) => r.earlyLeaveToday,
      lateComingToday: (r) => r.lateComingToday,
      absentCount: (r) => r.absentCount,
    };
    return sortByDir(rows, sort.key, sort.dir, getters[sort.key]);
  }, [rows, sort]);

  const totals = useMemo(() => ({
    proxyTotal: rows.reduce((s, r) => s + r.proxyTotal, 0),
    proxyToday: rows.reduce((s, r) => s + r.proxyToday, 0),
    earlyLeaveToday: rows.reduce((s, r) => s + r.earlyLeaveToday, 0),
    lateComingToday: rows.reduce((s, r) => s + r.lateComingToday, 0),
    absentCount: rows.reduce((s, r) => s + r.absentCount, 0),
    teachersWithAbsences: rows.filter((r) => r.earlyLeaveToday || r.lateComingToday || r.absentCount).length,
  }), [rows]);

  const maxProxy = Math.max(1, ...rows.map((r) => r.proxyTotal));

  const onSort = (key) => {
    setSort((s) => (s.key === key
      ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: ['proxyTotal', 'proxyToday', 'earlyLeaveToday', 'lateComingToday', 'absentCount'].includes(key) ? 'desc' : 'asc' }));
  };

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
            <h2 className="section-title">Summary</h2>
            <p className="muted mt-0.5 text-xs">
              Per-teacher total proxies (all time) plus today’s absence types for <span className="font-semibold text-slate-200">{formatDateLabel(date)}</span> ({date}).
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2 text-slate-400">
              <Users className="h-3.5 w-3.5" />
              <span className="text-[11px] uppercase">Teachers</span>
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-slate-100">{rows.length}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2 text-slate-400">
              <TrendingUp className="h-3.5 w-3.5" />
              <span className="text-[11px] uppercase">Total proxies</span>
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-slate-100">{totals.proxyTotal}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2 text-slate-400">
              <TrendingUp className="h-3.5 w-3.5" />
              <span className="text-[11px] uppercase">Proxies on date</span>
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-blue-300">{totals.proxyToday}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2 text-slate-400">
              <CalendarClock className="h-3.5 w-3.5" />
              <span className="text-[11px] uppercase">Early leave</span>
            </div>
            <p className={`mt-1 text-xl font-bold tabular-nums ${totals.earlyLeaveToday ? 'text-amber-300' : 'text-slate-500'}`}>{totals.earlyLeaveToday}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2 text-slate-400">
              <Clock3 className="h-3.5 w-3.5" />
              <span className="text-[11px] uppercase">Late coming</span>
            </div>
            <p className={`mt-1 text-xl font-bold tabular-nums ${totals.lateComingToday ? 'text-sky-300' : 'text-slate-500'}`}>{totals.lateComingToday}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <div className="flex items-center gap-2 text-slate-400">
              <UserX className="h-3.5 w-3.5" />
              <span className="text-[11px] uppercase">Absent</span>
            </div>
            <p className={`mt-1 text-xl font-bold tabular-nums ${totals.absentCount ? 'text-rose-300' : 'text-slate-500'}`}>{totals.absentCount}</p>
          </div>
        </div>

        <p className="px-4 pb-3 text-[11px] text-slate-500">
          {totals.teachersWithAbsences} teacher{totals.teachersWithAbsences === 1 ? '' : 's'} with absence types on this date.
          Counts include inactive teachers; only proxy assignments count toward totals.
        </p>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th className="table-th">Emp ID</th>
                <th className="table-th">Name</th>
                <th className="table-th">Position</th>
                <th className="table-th text-center">Total proxies</th>
                <th className="table-th text-center">On date</th>
                <th className="table-th text-center">Early leave</th>
                <th className="table-th text-center">Late coming</th>
                <th className="table-th text-center">Absent</th>
                <th className="table-th">Distribution</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-slate-400">
                    {loading ? 'Loading summary…' : 'No teachers found.'}
                  </td>
                </tr>
              ) : filtered.map((r) => {
                const active = r.active !== false;
                return (
                  <tr key={r.id} className={active ? '' : 'opacity-60'}>
                    <td className="table-td font-mono text-xs font-semibold text-slate-200">{r.empId || <span className="font-sans text-slate-500">—</span>}</td>
                    <td className="table-td">
                      <span className="font-semibold text-slate-100">{r.name}</span>
                      {!active && <span className="ml-2 badge bg-slate-800 text-slate-400">Inactive</span>}
                    </td>
                    <td className="table-td text-xs text-slate-300">{r.position || '—'}</td>
                    <td className="table-td text-center">
                      <span className={`text-base font-bold tabular-nums ${r.proxyTotal > 0 ? 'text-slate-100' : 'text-slate-500'}`}>{r.proxyTotal}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`text-sm tabular-nums ${r.proxyToday > 0 ? 'text-blue-300' : 'text-slate-500'}`}>{r.proxyToday}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.earlyLeaveToday ? 'font-semibold text-amber-300' : 'text-slate-500'}`}>{r.earlyLeaveToday || '—'}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.lateComingToday ? 'font-semibold text-sky-300' : 'text-slate-500'}`}>{r.lateComingToday || '—'}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.absentCount ? 'font-semibold text-rose-300' : 'text-slate-500'}`}>{r.absentCount || '—'}</span>
                    </td>
                    <td className="table-td">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 min-w-[60px] flex-1 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-blue-500/80"
                            style={{ width: `${Math.round((r.proxyTotal / maxProxy) * 100)}%` }}
                            title={`${r.proxyTotal} total proxies`}
                          />
                        </div>
                        <span className="w-16 text-right text-[11px] tabular-nums text-slate-400">{r.proxyTotal} total</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-slate-500">
          <span>Sorted by {sort.key === 'proxyTotal' ? 'total proxies' : sort.key}. Click a column header to sort.</span>
          <span className="text-slate-400">{rows.length} teachers · {totals.proxyTotal} proxies all time</span>
        </div>
      </div>
    </div>
  );
}
