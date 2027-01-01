import React, { useEffect, useMemo, useState } from 'react';
import {
  Users, TrendingUp, CalendarClock, Clock3, UserX, RefreshCw, AlertCircle, X,
  Search, CalendarRange,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { computePeriodSummary } from '../services/domain.js';
import { SortTh, StatCard } from '../components/common.jsx';
import {
  MONTH_NAMES, formatDateLabel, isValidDateString, monthRange, sortByDir, todayLocalISO, ytdRange,
} from '../utils/format.js';

const SORT_LABELS = {
  empId: 'Emp ID',
  name: 'Name',
  position: 'Position',
  proxyTotal: 'Total proxies',
  earlyLeave: 'Early leave',
  lateComing: 'Late coming',
  absentCount: 'Absent',
};

export default function Summary({ date }) {
  const [teachers, setTeachers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [absences, setAbsences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('ytd'); // 'ytd' (1 Jan – selected date) | 'month'
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const base = isValidDateString(date) ? date : todayLocalISO();
    return base.slice(0, 7);
  });
  const [sort, setSort] = useState({ key: 'empId', dir: 'asc' });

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

  // Load records once; changing date or month recomputes in-memory without refetching everything.
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const range = useMemo(
    () => (mode === 'month' ? monthRange(selectedMonth) : ytdRange(date)),
    [mode, selectedMonth, date],
  );

  const rows = useMemo(
    () => computePeriodSummary({ teachers, assignments, absences, fromDate: range.fromDate, toDate: range.toDate }),
    [teachers, assignments, absences, range.fromDate, range.toDate],
  );

  const yearOptions = useMemo(() => {
    const years = new Set();
    const baseYear = isValidDateString(date) ? Number(date.slice(0, 4)) : new Date().getFullYear();
    for (let y = baseYear - 2; y <= baseYear + 2; y += 1) years.add(y);
    years.add(new Date().getFullYear());
    for (const item of [...assignments, ...absences]) {
      if (typeof item?.date === 'string' && /^\d{4}-/.test(item.date)) years.add(Number(item.date.slice(0, 4)));
    }
    return [...years].sort((a, b) => a - b);
  }, [assignments, absences, date]);

  const filtered = useMemo(() => {
    const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = rows.filter((r) => {
      if (tokens.length === 0) return true;
      const hay = `${r.empId || ''} ${r.name || ''} ${r.position || ''}`.toLowerCase();
      return tokens.every((token) => hay.includes(token));
    });
    const getters = {
      empId: (r) => (r.empId ? r.empId : '\uffff'),
      name: (r) => r.name,
      position: (r) => r.position || '\uffff',
      proxyTotal: (r) => r.proxyTotal,
      earlyLeave: (r) => r.earlyLeave,
      lateComing: (r) => r.lateComing,
      absentCount: (r) => r.absentCount,
    };
    // Pre-sort by name so equal/blank Emp IDs still have a deterministic, alphabetical order.
    const preSorted = [...matching].sort((a, b) => a.name.localeCompare(b.name));
    return sortByDir(preSorted, sort.key, sort.dir, getters[sort.key]);
  }, [rows, search, sort]);

  const totals = useMemo(() => ({
    proxyTotal: filtered.reduce((s, r) => s + r.proxyTotal, 0),
    earlyLeave: filtered.reduce((s, r) => s + r.earlyLeave, 0),
    lateComing: filtered.reduce((s, r) => s + r.lateComing, 0),
    absentCount: filtered.reduce((s, r) => s + r.absentCount, 0),
  }), [filtered]);

  const onSort = (key) => {
    setSort((s) => (s.key === key
      ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: ['empId', 'name', 'position'].includes(key) ? 'asc' : 'desc' }));
  };

  const resetFilters = () => {
    setSearch('');
    setMode('ytd');
    const base = isValidDateString(date) ? date : todayLocalISO();
    setSelectedMonth(base.slice(0, 7));
    setSort({ key: 'empId', dir: 'asc' });
  };

  const hasActiveFilters = Boolean(search.trim())
    || mode !== 'ytd'
    || sort.key !== 'empId'
    || sort.dir !== 'asc';

  const rangeText = range.fromDate && range.toDate
    ? `${formatDateLabel(range.fromDate)} – ${formatDateLabel(range.toDate)}`
    : 'selected period';
  const monthNameText = mode === 'month' ? MONTH_NAMES[Number(selectedMonth.slice(5, 7)) - 1] : '';
  const monthYearText = mode === 'month' ? `${monthNameText} ${selectedMonth.slice(0, 4)}` : '';

  return (
    <div className="space-y-4">
      {error && (
        <div className="alert-error justify-between">
          <div className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>
          <button type="button" className="text-red-200 hover:text-white" onClick={() => setError('')} aria-label="Dismiss error"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Summary</h2>
            <p className="muted mt-1 text-sm">
              Per-teacher proxy and absence totals for <span className="font-semibold text-white">{rangeText}</span> (inclusive).
              Default covers 1 January to the selected working date.
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 items-end gap-4 lg:grid-cols-12">
            {/* Search */}
            <div className="lg:col-span-5">
              <label htmlFor="summary-search" className="label">Search teachers</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
                <input
                  id="summary-search"
                  type="text"
                  className="input pl-10 pr-10"
                  placeholder="Search by Emp ID, name, or position…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-300 hover:bg-slate-700 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Period / month filter */}
            <div className="lg:col-span-7">
              <span className="label">Date range filter</span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-500 bg-[#1e293b] p-1">
                  <button
                    type="button"
                    onClick={() => setMode('ytd')}
                    aria-pressed={mode === 'ytd'}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                      mode === 'ytd' ? 'bg-blue-700 text-white shadow-sm' : 'text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    1 Jan – selected date
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('month')}
                    aria-pressed={mode === 'month'}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                      mode === 'month' ? 'bg-blue-700 text-white shadow-sm' : 'text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    By month
                  </button>
                </div>

                {mode === 'month' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter month"
                      className="input w-auto min-w-[9rem]"
                      value={selectedMonth.slice(5, 7)}
                      onChange={(e) => setSelectedMonth(`${selectedMonth.slice(0, 4)}-${e.target.value}`)}
                    >
                      {MONTH_NAMES.map((m, i) => (
                        <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter year"
                      className="input w-auto min-w-[6.5rem]"
                      value={Number(selectedMonth.slice(0, 4))}
                      onChange={(e) => setSelectedMonth(`${e.target.value}-${selectedMonth.slice(5, 7)}`)}
                    >
                      {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                )}

                {hasActiveFilters && (
                  <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={resetFilters}>
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-600/60 bg-[#253244] px-4 py-3 text-sm text-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarRange className="h-4 w-4 text-blue-300" />
              <span>
                Counting records from <span className="font-semibold text-white">{formatDateLabel(range.fromDate)}</span> to{' '}
                <span className="font-semibold text-white">{formatDateLabel(range.toDate)}</span> inclusive
              </span>
              <span className="pill">{mode === 'month' ? monthYearText : 'Jan 1 to selected date'}</span>
            </div>
            <span className="text-xs text-slate-300">Only active (non-cancelled) proxy assignments are counted.</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard
          icon={Users}
          label="Teachers"
          value={filtered.length}
          sub={filtered.length === rows.length ? 'All teachers listed' : `Filtered from ${rows.length}`}
          tone="blue"
        />
        <StatCard
          icon={TrendingUp}
          label="Total proxies"
          value={totals.proxyTotal}
          sub={rangeText}
          tone="emerald"
        />
        <StatCard
          icon={CalendarClock}
          label="Early leave"
          value={totals.earlyLeave}
          sub={rangeText}
          tone="amber"
        />
        <StatCard
          icon={Clock3}
          label="Late coming"
          value={totals.lateComing}
          sub={rangeText}
          tone="violet"
        />
        <StatCard
          icon={UserX}
          label="Absent"
          value={totals.absentCount}
          sub={rangeText}
          tone="rose"
        />
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-600/60 px-5 py-3.5">
          <p className="text-sm text-slate-200">
            Showing <span className="font-semibold text-white">{filtered.length}</span> of{' '}
            <span className="font-semibold text-white">{rows.length}</span> teachers
            {search.trim() ? <> · matching <span className="font-semibold text-white">“{search.trim()}”</span></> : null}
          </p>
          <span className="text-xs text-slate-300">Period: {rangeText}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <SortTh label="Emp ID" sortKey="empId" sort={sort} onSort={onSort} />
                <SortTh label="Name" sortKey="name" sort={sort} onSort={onSort} />
                <SortTh label="Position" sortKey="position" sort={sort} onSort={onSort} />
                <SortTh label="Total proxies" sortKey="proxyTotal" sort={sort} onSort={onSort} align="center" />
                <SortTh label="Early leave" sortKey="earlyLeave" sort={sort} onSort={onSort} align="center" />
                <SortTh label="Late coming" sortKey="lateComing" sort={sort} onSort={onSort} align="center" />
                <SortTh label="Absent" sortKey="absentCount" sort={sort} onSort={onSort} align="center" />
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-300">
                    {loading ? (
                      'Loading summary…'
                    ) : search.trim() ? (
                      <div className="space-y-3">
                        <p>No teachers match “{search.trim()}”.</p>
                        <button type="button" className="btn-secondary" onClick={() => setSearch('')}>Clear search</button>
                      </div>
                    ) : (
                      'No teachers found.'
                    )}
                  </td>
                </tr>
              ) : filtered.map((r) => {
                const active = r.active !== false;
                return (
                  <tr key={r.id} className={active ? '' : 'opacity-75'}>
                    <td className="table-td font-mono text-sm font-semibold text-slate-100">
                      {r.empId || <span className="font-sans font-normal text-slate-400">—</span>}
                    </td>
                    <td className="table-td">
                      <span className="font-semibold text-white">{r.name}</span>
                      {!active && <span className="badge ml-2 bg-slate-700 text-slate-200">Inactive</span>}
                    </td>
                    <td className="table-td text-slate-200">{r.position || '—'}</td>
                    <td className="table-td text-center">
                      <span className={`text-base font-bold tabular-nums ${r.proxyTotal > 0 ? 'text-white' : 'text-slate-400'}`}>{r.proxyTotal}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.earlyLeave ? 'font-semibold text-amber-300' : 'text-slate-400'}`}>{r.earlyLeave || '—'}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.lateComing ? 'font-semibold text-sky-300' : 'text-slate-400'}`}>{r.lateComing || '—'}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.absentCount ? 'font-semibold text-rose-300' : 'text-slate-400'}`}>{r.absentCount || '—'}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-600/60 px-5 py-3 text-xs text-slate-200">
          <span>
            Sorted by <span className="font-semibold text-white">{SORT_LABELS[sort.key] || sort.key}</span> ({sort.dir === 'asc' ? 'ascending' : 'descending'})
            {' '}· Click a column header to change sorting
          </span>
          <span className="text-slate-300">Range totals ({rangeText})</span>
        </div>
      </div>
    </div>
  );
}
