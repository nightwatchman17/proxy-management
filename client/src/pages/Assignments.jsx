import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles, Save, Trash2, RefreshCw, Check, CheckCircle, RotateCw,
  Pencil, Ban, Undo2, UserX, AlertCircle, Loader2, X, ArrowRight, Search,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import Modal from '../components/Modal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { EmptyState, LoadBar } from '../components/common.jsx';
import { formatDateLabel, formatErrorList, teacherLabel, DAY_FROM_DATE } from '../utils/format.js';
import { useAuth } from '../auth/AuthContext.jsx';

const ensurePlanId = (row, idx = 0) => ({
  ...row,
  id: String(row.id || '').startsWith('plan_')
    ? row.id
    : `plan_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
  status: row.proxyTeacherId ? (row.status === 'APPROVED' ? 'APPROVED' : 'ASSIGNED') : 'UNASSIGNED',
});

export default function Assignments({ date, onNavigate, stagedByDate, setStagedByDate }) {
  const { canEdit } = useAuth();
  const [saved, setSaved] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [absences, setAbsences] = useState([]);
  const [dash, setDash] = useState(null);

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [lastSummary, setLastSummary] = useState(null);

  const [showCancelled, setShowCancelled] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [proxyModal, setProxyModal] = useState(null); // { kind, row, teacherId, error, saving }

  const stagedRaw = stagedByDate[date] || [];
  const staged = useMemo(() => stagedRaw.map((r, i) => ensurePlanId(r, i)), [stagedRaw]); // eslint-disable-line react-hooks/exhaustive-deps

  const setStaged = (updater) => {
    if (!canEdit) return;
    setStagedByDate((prev) => {
      const current = prev[date] || [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [date]: next };
    });
  };

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const refreshAll = async () => {
    const [a, t, ab, d] = await Promise.all([
      api.assignments.list({ date }),
      api.teachers.list(),
      api.absences.list({ date }),
      api.dashboard.daily(date),
    ]);
    setSaved(a);
    setTeachers(t);
    setAbsences(ab);
    setDash(d);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      setSuccess('');
      setLastSummary(null);
      try {
        const [a, t, ab, d] = await Promise.all([
          api.assignments.list({ date }),
          api.teachers.list(),
          api.absences.list({ date }),
          api.dashboard.daily(date),
        ]);
        if (!cancelled) {
          setSaved(a); setTeachers(t); setAbsences(ab); setDash(d);
        }
      } catch (e) {
        if (!cancelled) setError({ title: e.message || 'Failed to load assignments' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [date]);

  const day = dash?.day || DAY_FROM_DATE(date);

  const activeSaved = useMemo(
    () => saved.filter((a) => showCancelled || statusFilter === 'CANCELLED' || a.status !== 'CANCELLED'),
    [saved, showCancelled, statusFilter]
  );

  const matchesRowFilter = (row) => {
    if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const absentT = teacherMap.get(row.absentTeacherId);
    const proxyT = row.proxyTeacherId ? teacherMap.get(row.proxyTeacherId) : null;
    const hay = `${row.absentTeacherName} ${absentT?.empId || ''} ${row.proxyTeacherName || ''} ${proxyT?.empId || ''} ${row.className} ${row.subject} ${row.note || ''}`.toLowerCase();
    return hay.includes(q);
  };

  const filteredStaged = useMemo(() => staged.filter(matchesRowFilter), [staged, search, statusFilter, teacherMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const filteredSaved = useMemo(() => activeSaved.filter(matchesRowFilter), [activeSaved, search, statusFilter, teacherMap]); // eslint-disable-line react-hooks/exhaustive-deps

  // Group by absent teacher for clean reading
  const groupByAbsent = (rows) => {
    const groups = [];
    const idxMap = new Map();
    for (const r of rows) {
      const key = r.absentTeacherId || r.absentTeacherName;
      if (!idxMap.has(key)) {
        const t = teacherMap.get(r.absentTeacherId);
        const g = { key, title: r.absentTeacherName || t?.name || 'Absent teacher', empId: t?.empId || '', rows: [] };
        idxMap.set(key, g);
        groups.push(g);
      }
      idxMap.get(key).rows.push(r);
    }
    return groups;
  };

  const stagedGroups = useMemo(() => groupByAbsent(filteredStaged), [filteredStaged, teacherMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const savedGroups = useMemo(() => groupByAbsent(filteredSaved), [filteredSaved, teacherMap]); // eslint-disable-line react-hooks/exhaustive-deps

  const runWithBusy = async (key, fn) => {
    setBusyKey(key);
    setError(null);
    setSuccess('');
    try {
      await fn();
    } catch (e) {
      setError(formatErrorList(e));
    } finally {
      setBusyKey(null);
    }
  };

  const generate = () => canEdit && runWithBusy('generate', async () => {
    const freshAbs = await api.absences.list({ date });
    const absentIds = freshAbs.map((a) => a.teacherId);
    if (!absentIds.length) {
      setError({ title: `No absences are saved for ${formatDateLabel(date)}. Mark absent teachers first, then generate proxies.` });
      return;
    }
    if (staged.length > 0 && !window.confirm(`Replace the ${staged.length} current unsaved suggestions with a fresh plan? Saved assignments are not affected.`)) {
      return;
    }
    const plan = await api.assignments.generate(date, absentIds);
    const rows = (plan.assignments || []).map((r, i) => ensurePlanId(r, i));
    setStaged(rows);
    setLastSummary(plan.summary);
    setAbsences(freshAbs);
  });

  const saveAll = () => canEdit && runWithBusy('save', async () => {
    const created = await api.assignments.save(date, staged);
    setStagedByDate((prev) => ({ ...prev, [date]: [] }));
    setLastSummary(null);
    await refreshAll();
    setSuccess(`Saved ${created.length} assignment${created.length === 1 ? '' : 's'} for ${formatDateLabel(date)}. Proxy counts now include them.`);
  });

  const discardStaged = () => {
    if (!canEdit || !staged.length) return;
    if (!window.confirm(`Discard ${staged.length} unsaved suggestion${staged.length === 1 ? '' : 's'} for ${formatDateLabel(date)}? Saved assignments are not affected.`)) return;
    setStaged([]);
    setLastSummary(null);
    setSuccess('Discarded unsaved suggestions.');
  };

  const regenerateStaged = (row) => canEdit && runWithBusy(`staged-regen:${row.id}`, async () => {
    const next = await api.assignments.previewRow(date, row, staged);
    setStaged((prev) => prev.map((r) => (r.id === row.id ? ensurePlanId({ ...next, id: row.id }) : r)));
  });

  const toggleStagedApprove = (row) => {
    if (!canEdit || !row.proxyTeacherId) return;
    setStaged((prev) => prev.map((r) => (
      r.id === row.id ? { ...r, status: r.status === 'APPROVED' ? 'ASSIGNED' : 'APPROVED' } : r
    )));
  };

  const savedAction = (key, fn) => canEdit && runWithBusy(`saved:${key}`, async () => {
    await fn();
    await refreshAll();
  });

  const approveSaved = (row) => savedAction(`approve:${row.id}`, async () => {
    await api.assignments.update(row.id, { status: row.status === 'APPROVED' ? 'ASSIGNED' : 'APPROVED' });
  });

  const regenerateSaved = (row) => savedAction(`regen:${row.id}`, async () => {
    await api.assignments.regenerate(row.id);
  });

  const cancelSaved = (row) => {
    if (!canEdit) return;
    if (!window.confirm(`Cancel the proxy assignment for class ${row.className} on ${formatDateLabel(row.date)}?\n\nThe assigned teacher's proxy count will decrease by 1.`)) return;
    savedAction(`cancel:${row.id}`, () => api.assignments.update(row.id, { status: 'CANCELLED' }));
  };

  const restoreSaved = (row) => savedAction(`restore:${row.id}`, async () => {
    try {
      await api.assignments.update(row.id, { status: row.proxyTeacherId ? 'ASSIGNED' : 'UNASSIGNED' });
    } catch (e) {
      throw new Error(e.reasons?.length ? `${e.message}` : e.message);
    }
  });

  const openProxyModal = (kind, row) => {
    if (!canEdit) return;
    setProxyModal({
      kind, row, teacherId: row.proxyTeacherId || '', error: '', saving: false,
    });
  };

  const saveProxyModal = async () => {
    if (!canEdit || !proxyModal) return;
    const { kind, row, teacherId } = proxyModal;
    const teacher = teacherId ? teacherMap.get(teacherId) : null;
    setProxyModal((m) => ({ ...m, saving: true, error: '' }));
    try {
      if (kind === 'staged') {
        setStaged((prev) => prev.map((r) => (r.id === row.id ? {
          ...r,
          proxyTeacherId: teacher ? teacher.id : null,
          proxyTeacherName: teacher ? teacher.name : null,
          status: teacher ? (r.status === 'APPROVED' ? 'APPROVED' : 'ASSIGNED') : 'UNASSIGNED',
        } : r)));
        setProxyModal(null);
      } else {
        await api.assignments.update(row.id, { proxyTeacherId: teacher ? teacher.id : null });
        await refreshAll();
        setProxyModal(null);
      }
    } catch (e) {
      setProxyModal((m) => ({ ...m, saving: false, error: e.reasons?.length ? `${e.message} (${e.reasons.join('; ')})` : e.message }));
    }
  };

  const proxyPickList = useMemo(() => {
    const absentSet = new Set(absences.map((a) => a.teacherId));
    if (proxyModal?.row?.absentTeacherId) absentSet.add(proxyModal.row.absentTeacherId);
    return [...teachers]
      .filter((t) => t.active && !absentSet.has(t.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [teachers, absences, proxyModal]);

  const workloadPills = useMemo(
    () => (dash?.workloads || []).filter((w) => w.proxy > 0).sort((a, b) => b.proxy - a.proxy || b.proxyTotal - a.proxyTotal),
    [dash]
  );

  return (
    <div className="space-y-4">
      {/* Action header */}
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-800">Proxy assignments</h2>
              <span className="pill !py-0.5 text-xs">{day} · {formatDateLabel(date)}</span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {absences.length} teacher{absences.length === 1 ? '' : 's'} marked absent on this date ·{' '}
              {canEdit
                ? <>Suggestions stay unsaved until you click <span className="font-semibold text-slate-700">Save all</span>.</>
                : 'Read-only view of saved proxy assignments.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => runWithBusy('refresh', refreshAll)} disabled={busyKey !== null}>
              <RefreshCw className={`h-4 w-4 ${busyKey === 'refresh' ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canEdit && staged.length > 0 && (
              <button type="button" className="btn-danger" onClick={discardStaged} disabled={busyKey !== null}>
                <Trash2 className="h-4 w-4" /> Discard staged
              </button>
            )}
            {canEdit && (
              <>
                <button type="button" className={`${staged.length ? 'btn-secondary' : 'btn-primary'}`} onClick={generate} disabled={busyKey !== null || loading}>
                  {busyKey === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {busyKey === 'generate' ? 'Generating…' : staged.length ? 'Regenerate suggestions' : 'Generate suggestions'}
                </button>
                <button type="button" className="btn-primary" onClick={saveAll} disabled={busyKey !== null || staged.length === 0}>
                  {busyKey === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save all{staged.length ? ` (${staged.length})` : ''}
                </button>
              </>
            )}
          </div>
        </div>

        {canEdit && staged.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-800">
            <span>
              <strong>{staged.length}</strong> unsaved suggestion{staged.length === 1 ? '' : 's'} for {formatDateLabel(date)} — proxy totals do <strong>not</strong> increase until you click <strong>Save all</strong>.
            </span>
            <span className="flex items-center gap-3">
              <span>Staged rows only affect this date’s draft.</span>
              <button type="button" className="underline hover:text-slate-900" onClick={saveAll} disabled={busyKey !== null}>Save now →</button>
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="alert-error flex-col gap-2">
          <div className="flex w-full items-start justify-between gap-2">
            <div className="flex items-start gap-2 font-semibold"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error.title}</span></div>
            <button type="button" onClick={() => setError(null)} className="text-red-700 hover:text-slate-900" aria-label="Dismiss error"><X className="h-4 w-4" /></button>
          </div>
          {error.lines?.length > 0 && (
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-6 text-xs">
              {error.lines.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          )}
          {error.title?.includes('nothing was saved') && (
            <p className="text-xs text-red-700">Tip: remove conflicting staged rows (×), re-pick a proxy, or cancel/reassign the conflicting saved row — then click Save all again.</p>
          )}
        </div>
      )}

      {success && (
        <div className="alert-success flex items-center justify-between gap-2">
          <span className="flex items-center gap-2"><CheckCircle className="h-4 w-4 shrink-0" />{success}</span>
          <button type="button" className="text-xs underline" onClick={() => setSuccess('')}>Dismiss</button>
        </div>
      )}

      {canEdit && lastSummary && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-blue-200 bg-blue-50 px-5 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-blue-900">
            <span className="font-semibold text-blue-700">Plan summary:</span>
            <span>{lastSummary.generatedCount} suggestions ({lastSummary.assignedCount} assigned, {lastSummary.unassignedCount} unassigned)</span>
            <span>{lastSummary.affectedClassCount} affected classes from {lastSummary.absentTeacherCount} absent teachers</span>
            {lastSummary.skippedDuplicateCount > 0 && (
              <span className="text-slate-500">{lastSummary.skippedDuplicateCount} slot(s) skipped (already covered / one per class)</span>
            )}
          </div>
          <button type="button" className="text-blue-700 hover:underline" onClick={() => onNavigate?.('absences')}>Change absences</button>
        </div>
      )}

      {/* Absences strip */}
      {absences.length > 0 && (
        <div className="card px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600"><UserX className="h-3.5 w-3.5 text-rose-600" /> Absent ({absences.length}):</span>
            {absences.map((a) => {
              const t = teacherMap.get(a.teacherId);
              return (
                <span key={a.id || a.teacherId} className="pill !py-0.5 text-xs" title={a.reason || ''}>
                  {t?.empId && <span className="font-mono text-xs text-slate-600">{t.empId}</span>}
                  {t?.name || a.teacherId}
                </span>
              );
            })}
            <button type="button" onClick={() => onNavigate?.('absences')} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
              {canEdit ? 'Edit absences' : 'View absences'} <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="card flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input className="input !py-1.5 !pl-8 text-xs" placeholder="Filter by teacher, Emp ID, class, subject…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input w-auto !py-1.5 text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="ALL">All statuses</option>
          <option value="ASSIGNED">Assigned</option>
          <option value="APPROVED">Approved</option>
          <option value="UNASSIGNED">Unassigned</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="h-3.5 w-3.5 rounded border-slate-200" />
          Show cancelled saved rows
        </label>
      </div>

      {/* Staged suggestions (developer only) */}
      {canEdit && (
      <div className="card overflow-hidden">
        <div className="card-header !py-3.5">
          <div>
            <h3 className="section-title">Unsaved suggestions ({staged.length})</h3>
            <p className="text-xs text-slate-600">Review, re-pick proxies, or approve here — changes apply to the database only when saved.</p>
          </div>
          {staged.length > 0 && (
            <button type="button" className="btn-primary !py-1.5 text-xs" onClick={saveAll} disabled={busyKey !== null}>
              {busyKey === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save all suggestions
            </button>
          )}
        </div>
        {staged.length === 0 ? (
          <EmptyState
            title="No unsaved suggestions"
            description={absences.length ? 'Click “Generate suggestions” to build a proxy plan from today’s saved absences.' : 'Mark absent teachers on the Absences page first.'}
            action={absences.length
              ? <button type="button" className="btn-primary" onClick={generate} disabled={busyKey !== null}><Sparkles className="h-4 w-4" /> Generate suggestions</button>
              : <button type="button" className="btn-primary" onClick={() => onNavigate?.('absences')}>Go to Absences <ArrowRight className="h-4 w-4" /></button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="table-th">Class</th>
                  <th className="table-th">Subject</th>
                  <th className="table-th">Time</th>
                  <th className="table-th">Suggested proxy teacher</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Row actions</th>
                </tr>
              </thead>
              {stagedGroups.map((g) => (
                <tbody key={g.key}>
                  <tr className="bg-slate-50 hover:!bg-slate-50">
                    <td colSpan={6} className="border-y border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
                      Absent: {g.title} {g.empId && <span className="ml-1 font-mono font-normal text-slate-500">(Emp ID {g.empId})</span>}
                      <span className="ml-2 font-normal text-slate-500">· {g.rows.length} suggestion{g.rows.length === 1 ? '' : 's'}</span>
                    </td>
                  </tr>
                  {g.rows.map((row) => {
                    const proxyT = row.proxyTeacherId ? teacherMap.get(row.proxyTeacherId) : null;
                    const isRowBusy = busyKey === `staged-regen:${row.id}`;
                    return (
                      <tr key={row.id}>
                        <td className="table-td">
                          <div className="font-semibold text-slate-800">{row.className}{row.section ? ` · ${row.section}` : ''}</div>
                          <div className="text-xs text-slate-600">{row.version} · {row.periodLabel}</div>
                        </td>
                        <td className="table-td text-xs">{row.subject}</td>
                        <td className="table-td font-mono text-xs text-slate-700">{row.startTime}–{row.endTime}</td>
                        <td className="table-td">
                          {row.proxyTeacherId ? (
                            <>
                              <div className="font-semibold text-slate-800">{row.proxyTeacherName || proxyT?.name}</div>
                              {proxyT?.empId && <div className="font-mono text-xs text-slate-600">Emp ID {proxyT.empId}</div>}
                            </>
                          ) : (
                            <span className="text-xs font-medium text-amber-800">No proxy selected</span>
                          )}
                        </td>
                        <td className="table-td"><StatusBadge status={row.status} /></td>
                        <td className="table-td">
                          <div className="flex items-center justify-end gap-1">
                            <button type="button" className="icon-btn" title="Re-suggest proxy for this row" disabled={busyKey !== null} onClick={() => regenerateStaged(row)}>
                              <RotateCw className={`h-3.5 w-3.5 ${isRowBusy ? 'animate-spin' : ''}`} />
                            </button>
                            <button
                              type="button"
                              className={`icon-btn ${row.status === 'APPROVED' ? '!border-blue-300 !text-blue-700' : ''}`}
                              title={row.proxyTeacherId ? (row.status === 'APPROVED' ? 'Unapprove (back to Assigned)' : 'Approve locally') : 'Cannot approve without a proxy teacher'}
                              disabled={!row.proxyTeacherId || busyKey !== null}
                              onClick={() => toggleStagedApprove(row)}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" className="icon-btn" title="Choose proxy teacher" disabled={busyKey !== null} onClick={() => openProxyModal('staged', row)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" className="icon-btn hover:!text-red-700" title="Remove this row from suggestions" disabled={busyKey !== null} onClick={() => setStaged((prev) => prev.filter((r) => r.id !== row.id))}>
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>
      )}

      {/* Saved assignments */}
      <div className="card overflow-hidden">
        <div className="card-header !py-3.5">
          <div>
            <h3 className="section-title">Saved assignments ({dash?.assignments ?? 0} active · {saved.length} total)</h3>
            <p className="text-xs text-slate-600">
              {canEdit
                ? 'Every action below updates the same record in place — approving or regenerating never double-counts.'
                : 'Read-only list of saved proxy assignments for the selected date.'}
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th className="table-th">Absent teacher</th>
                <th className="table-th">Class</th>
                <th className="table-th">Time</th>
                <th className="table-th">Proxy teacher</th>
                <th className="table-th">Status</th>
                <th className="table-th">Note</th>
                {canEdit && <th className="table-th text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filteredSaved.length === 0 ? (
                <EmptyState
                  colSpan={canEdit ? 7 : 6}
                  title={loading ? 'Loading saved assignments…' : 'No saved assignments for this date'}
                  description={canEdit ? 'Generate suggestions above and click Save all to store assignments.' : 'Saved proxy assignments for this date will appear here.'}
                />
              ) : filteredSaved.map((row) => {
                const absentT = teacherMap.get(row.absentTeacherId);
                const proxyT = row.proxyTeacherId ? teacherMap.get(row.proxyTeacherId) : null;
                const prefix = `saved:`;
                const isThisBusy = Boolean(busyKey?.startsWith(prefix) && busyKey.endsWith(row.id));
                const isCancelled = row.status === 'CANCELLED';
                return (
                  <tr key={row.id} className={isCancelled ? 'opacity-55' : ''}>
                    <td className="table-td">
                      <div className="font-medium text-slate-800">{row.absentTeacherName}</div>
                      {absentT?.empId && <div className="font-mono text-xs text-slate-600">Emp ID {absentT.empId}</div>}
                    </td>
                    <td className="table-td">
                      <div className="font-semibold text-slate-800">{row.className}{row.section ? ` · ${row.section}` : ''}</div>
                      <div className="text-xs text-slate-600">{row.subject}{row.version ? ` · ${row.version}` : ''}</div>
                    </td>
                    <td className="table-td font-mono text-xs text-slate-700">{row.startTime}–{row.endTime}</td>
                    <td className="table-td">
                      {row.proxyTeacherId ? (
                        <>
                          <div className="font-semibold text-slate-800">{row.proxyTeacherName || proxyT?.name}</div>
                          {proxyT?.empId && <div className="font-mono text-xs text-slate-600">Emp ID {proxyT.empId}</div>}
                        </>
                      ) : <span className="text-xs text-amber-800">Unassigned</span>}
                    </td>
                    <td className="table-td"><StatusBadge status={row.status} /></td>
                    <td className="table-td max-w-[160px] truncate text-xs text-slate-600" title={row.note || ''}>{row.note || '—'}</td>
                    {canEdit && (
                    <td className="table-td">
                      {isCancelled ? (
                        <div className="flex justify-end">
                          <button type="button" className="btn-secondary !px-2 !py-1 text-xs" disabled={busyKey !== null} onClick={() => restoreSaved(row)} title="Restore this assignment">
                            <Undo2 className="h-3 w-3" /> Restore
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            className={`icon-btn ${row.status === 'APPROVED' ? '!border-blue-300 !bg-blue-50 !text-blue-700' : 'hover:!text-emerald-700'}`}
                            title={row.status === 'APPROVED' ? 'Approved (click to unapprove)' : 'Approve assignment'}
                            disabled={busyKey !== null || !row.proxyTeacherId}
                            onClick={() => approveSaved(row)}
                          >
                            <CheckCircle className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" className="icon-btn" title="Regenerate proxy for this assignment" disabled={busyKey !== null || isThisBusy} onClick={() => regenerateSaved(row)}>
                            <RotateCw className={`h-3.5 w-3.5 ${busyKey === `saved:regen:${row.id}` ? 'animate-spin' : ''}`} />
                          </button>
                          <button type="button" className="icon-btn" title="Edit / choose proxy teacher (validated)" disabled={busyKey !== null} onClick={() => openProxyModal('saved', row)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" className="icon-btn hover:!text-red-700" title="Cancel assignment (decrements proxy count)" disabled={busyKey !== null} onClick={() => cancelSaved(row)}>
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live workload summary */}
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-700">Teachers covering proxies on {formatDateLabel(date)}</h4>
          <span className="text-xs text-slate-600">Saved rows only · Regular + proxy vs daily limit</span>
        </div>
        {workloadPills.length === 0 ? (
          <p className="text-xs text-slate-600">No saved proxy assignments yet for this date.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {workloadPills.map((w) => (
              <div key={w.teacherId} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-700">{w.name}</p>
                  <p className="text-xs text-slate-600">
                    {w.empId ? `Emp ${w.empId} · ` : ''}+{w.proxy} prox{w.proxy === 1 ? 'y' : 'ies'} · {w.proxyTotal} all-time
                  </p>
                </div>
                <LoadBar value={w.total} max={w.maxDailyClasses} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit proxy modal */}
      <Modal
        open={canEdit && Boolean(proxyModal)}
        onClose={() => setProxyModal(null)}
        title={proxyModal?.kind === 'saved' ? 'Change proxy teacher (saved)' : 'Choose proxy teacher (suggestion)'}
        subtitle={proxyModal ? `Class ${proxyModal.row.className} · ${proxyModal.row.subject} · ${proxyModal.row.startTime}–${proxyModal.row.endTime}` : ''}
        footer={proxyModal && (
          <>
            <button type="button" className="btn-secondary" onClick={() => setProxyModal(null)} disabled={proxyModal.saving}>Cancel</button>
            <button type="button" className="btn-primary" onClick={saveProxyModal} disabled={proxyModal.saving}>
              {proxyModal.saving ? 'Checking…' : proxyModal.kind === 'saved' ? 'Save proxy teacher' : 'Apply to suggestion'}
            </button>
          </>
        )}
      >
        {proxyModal && (
          <div className="space-y-4">
            {proxyModal.error && <div className="alert-error">{proxyModal.error}</div>}
            <div>
              <label className="label">Proxy teacher</label>
              <select className="input" value={proxyModal.teacherId} onChange={(e) => setProxyModal({ ...proxyModal, teacherId: e.target.value })}>
                <option value="">— No proxy (Unassigned) —</option>
                {proxyPickList.map((t) => {
                  const w = dash?.workloads?.find((x) => x.teacherId === t.id);
                  return (
                    <option key={t.id} value={t.id}>
                      {teacherLabel(t)} — {t.subjects?.includes(proxyModal.row.subject) ? `✓ ${proxyModal.row.subject}` : t.position || 'Teacher'}{w ? ` (load ${w.total}/${w.maxDailyClasses}, +${w.proxy} proxy)` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <p className="text-xs text-slate-600">
              {proxyModal.kind === 'saved'
                ? 'Saved changes are checked immediately against absence, daily limit, regular routine, and other proxy time conflicts. Approving or changing teacher in place keeps row count unchanged.'
                : 'Suggestion changes are kept locally and re-validated against all other rows when you click Save all.'}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
