import React, { useEffect, useMemo, useState } from 'react';
import {
  Users, TrendingUp, CalendarClock, Clock3, UserX, RefreshCw, AlertCircle, X,
  Search, CalendarRange, Download,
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
  const [downloading, setDownloading] = useState(false);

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

  const downloadPdf = async () => {
    const { jsPDF } = await import('jspdf');

    // Portrait A4: simple, clean, fits 50 fixed rows per page.
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 28;
    const contentWidth = pageWidth - margin * 2;

    const ROWS_PER_PAGE = 50;
    const rowH = 13;
    const headerH = 16;

    const columns = [
      { key: 'sl', label: 'SL', width: 28, align: 'center' },
      { key: 'empId', label: 'Emp ID', width: 52, align: 'center' },
      { key: 'name', label: 'Name', width: 150, align: 'left' },
      { key: 'position', label: 'Position', width: 129, align: 'left' },
      { key: 'proxyTotal', label: 'Proxy', width: 45, align: 'center' },
      { key: 'earlyLeave', label: 'Early Leave', width: 50, align: 'center' },
      { key: 'lateComing', label: 'Late', width: 40, align: 'center' },
      { key: 'absentCount', label: 'Absent', width: 45, align: 'center' },
    ];
    // Fit columns exactly to printable width.
    const baseWidth = columns.reduce((s, c) => s + c.width, 0);
    const scale = contentWidth / baseWidth;
    for (const c of columns) c.width = Math.floor(c.width * scale);
    columns[2].width += contentWidth - columns.reduce((s, c) => s + c.width, 0); // absorb rounding into Name

    const safe = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
    const ellipsize = (value, maxWidth) => {
      const text = safe(value) || '—';
      if (doc.getTextWidth(text) <= maxWidth) return text;
      let out = text;
      while (out.length > 1 && doc.getTextWidth(`${out}…`) > maxWidth) out = out.slice(0, -1);
      return `${out}…`;
    };

    const rangeLabel = `${formatDateLabel(range.fromDate)} to ${formatDateLabel(range.toDate)}`;
    const periodLabel = mode === 'month' ? `Month: ${monthYearText}` : `Date: ${rangeLabel}`;

    const fileFrom = range.fromDate || 'start';
    const fileTo = range.toDate || 'end';
    const fileName = mode === 'month'
      ? `proxy-summary-${selectedMonth}.pdf`
      : `proxy-summary-${fileFrom}-to-${fileTo}.pdf`;

    const reportRows = filtered.map((r, idx) => ({
      sl: idx + 1,
      empId: r.empId || '—',
      name: r.name || '—',
      position: r.position || '—',
      proxyTotal: r.proxyTotal || 0,
      earlyLeave: r.earlyLeave || 0,
      lateComing: r.lateComing || 0,
      absentCount: r.absentCount || 0,
    }));

    const totalPages = Math.max(1, Math.ceil(reportRows.length / ROWS_PER_PAGE));

    const drawPage = (pageNumber, pageRows) => {
      if (pageNumber > 1) doc.addPage();

      // Simple header: title + date/period only.
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('Proxy Summary Report', margin, margin + 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(periodLabel, margin, margin + 26);
      if (mode === 'month') {
        // Show actual date span for month too, small and clear.
        doc.setFontSize(9);
        doc.text(`(${rangeLabel})`, margin + doc.getTextWidth(periodLabel) + 8, margin + 26);
      }

      const tableTop = margin + 40;
      const tableHeight = headerH + ROWS_PER_PAGE * rowH;
      const tableBottom = tableTop + tableHeight;

      // Table header.
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);

      let x = margin;
      for (const col of columns) {
        doc.rect(x, tableTop, col.width, headerH, 'S');
        const tx = col.align === 'center' ? x + col.width / 2 : x + 4;
        doc.text(col.label, tx, tableTop + 11, { align: col.align === 'center' ? 'center' : 'left' });
        x += col.width;
      }

      // Data rows (always draw 50 row slots so every page has a clean full grid).
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setLineWidth(0.4);
      for (let i = 0; i < ROWS_PER_PAGE; i += 1) {
        const row = pageRows[i] || null;
        const y = tableTop + headerH + i * rowH;
        let cx = margin;
        for (const col of columns) {
          doc.rect(cx, y, col.width, rowH, 'S');
          if (row) {
            const raw = row[col.key];
            const value = raw === 0 ? '0' : (safe(raw) || '—');
            const tx = col.align === 'center' ? cx + col.width / 2 : cx + 4;
            const maxW = col.width - 8;
            const text = col.align === 'center' ? String(value) : ellipsize(String(value), maxW);
            doc.text(text, tx, y + 9.5, { align: col.align === 'center' ? 'center' : 'left' });
          }
          cx += col.width;
        }
      }

      // Outer border (crisp).
      doc.setLineWidth(0.8);
      doc.rect(margin, tableTop, contentWidth, tableHeight, 'S');

      // Small page number only.
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(60, 60, 60);
      doc.text(`Page ${pageNumber} of ${totalPages}`, pageWidth - margin, pageHeight - 18, { align: 'right' });
      doc.setTextColor(0, 0, 0);
    };

    for (let p = 0; p < totalPages; p += 1) {
      const start = p * ROWS_PER_PAGE;
      drawPage(p + 1, reportRows.slice(start, start + ROWS_PER_PAGE));
    }

    doc.save(fileName);
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setError('');
    try {
      await downloadPdf();
    } catch (e) {
      setError(e?.message || 'Failed to download PDF report');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="alert-error justify-between">
          <div className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>
          <button type="button" className="text-red-700 hover:text-slate-900" onClick={() => setError('')} aria-label="Dismiss error"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Summary</h2>
            <p className="muted mt-1 text-sm">
              Per-teacher proxy and absence totals for <span className="font-semibold text-slate-900">{rangeText}</span> (inclusive).
              Default covers 1 January to the selected working date.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={load} disabled={loading || downloading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" className="btn-primary" onClick={handleDownloadPdf} disabled={loading || downloading || filtered.length === 0}>
              <Download className={`h-4 w-4 ${downloading ? 'animate-pulse' : ''}`} />
              {downloading ? 'Preparing PDF…' : 'Download PDF'}
            </button>
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 items-end gap-4 lg:grid-cols-12">
            {/* Search */}
            <div className="lg:col-span-5">
              <label htmlFor="summary-search" className="label">Search teachers</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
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
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
                <div className="inline-flex rounded-lg border border-slate-300 bg-[#efe6d8] p-1">
                  <button
                    type="button"
                    onClick={() => setMode('ytd')}
                    aria-pressed={mode === 'ytd'}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                      mode === 'ytd' ? 'bg-blue-700 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    1 Jan – selected date
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('month')}
                    aria-pressed={mode === 'month'}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
                      mode === 'month' ? 'bg-blue-700 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'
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

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarRange className="h-4 w-4 text-blue-700" />
              <span>
                Counting records from <span className="font-semibold text-slate-900">{formatDateLabel(range.fromDate)}</span> to{' '}
                <span className="font-semibold text-slate-900">{formatDateLabel(range.toDate)}</span> inclusive
              </span>
              <span className="pill">{mode === 'month' ? monthYearText : 'Jan 1 to selected date'}</span>
            </div>
            <span className="text-xs text-slate-600">Only active (non-cancelled) proxy assignments are counted.</span>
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <p className="text-sm text-slate-700">
            Showing <span className="font-semibold text-slate-900">{filtered.length}</span> of{' '}
            <span className="font-semibold text-slate-900">{rows.length}</span> teachers
            {search.trim() ? <> · matching <span className="font-semibold text-slate-900">“{search.trim()}”</span></> : null}
          </p>
          <span className="text-xs text-slate-600">Period: {rangeText}</span>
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
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-600">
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
                    <td className="table-td font-mono text-sm font-semibold text-slate-800">
                      {r.empId || <span className="font-sans font-normal text-slate-500">—</span>}
                    </td>
                    <td className="table-td">
                      <span className="font-semibold text-slate-900">{r.name}</span>
                      {!active && <span className="badge ml-2 bg-slate-100 text-slate-700">Inactive</span>}
                    </td>
                    <td className="table-td text-slate-700">{r.position || '—'}</td>
                    <td className="table-td text-center">
                      <span className={`text-base font-bold tabular-nums ${r.proxyTotal > 0 ? 'text-slate-900' : 'text-slate-500'}`}>{r.proxyTotal}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.earlyLeave ? 'font-semibold text-amber-800' : 'text-slate-500'}`}>{r.earlyLeave || '—'}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.lateComing ? 'font-semibold text-sky-700' : 'text-slate-500'}`}>{r.lateComing || '—'}</span>
                    </td>
                    <td className="table-td text-center">
                      <span className={`tabular-nums ${r.absentCount ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{r.absentCount || '—'}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3 text-xs text-slate-700">
          <span>
            Sorted by <span className="font-semibold text-slate-900">{SORT_LABELS[sort.key] || sort.key}</span> ({sort.dir === 'asc' ? 'ascending' : 'descending'})
            {' '}· Click a column header to change sorting
          </span>
          <span className="text-slate-600">Range totals ({rangeText})</span>
        </div>
      </div>
    </div>
  );
}
