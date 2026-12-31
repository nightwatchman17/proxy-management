import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Save, Sparkles, CheckSquare, Square, X, AlertCircle,
  Loader2, UserX, CheckCircle2,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { formatDateLabel, formatErrorList, DAY_FROM_DATE } from '../utils/format.js';

export default function Absences({ date, onDone, onPlanGenerated }) {
  const [teachers, setTeachers] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [savedAbsences, setSavedAbsences] = useState([]);
  const [selected, setSelected] = useState(() => new Set());
  const [reason, setReason] = useState('');
  const [reasonDirty, setReasonDirty] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // 'save' | 'generate' | null
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');

  const [search, setSearch] = useState('');
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [onlySelected, setOnlySelected] = useState(false);

  const headerCheckRef = useRef(null);

  const day = DAY_FROM_DATE(date);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [t, r] = await Promise.all([api.teachers.list(), api.routines.list()]);
        if (!cancelled) {
          setTeachers(t);
          setRoutines(r);
        }
      } catch (e) {
        if (!cancelled) setError({ title: e.message || 'Failed to load teachers' });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      setSuccess('');
      try {
        const list = await api.absences.list({ date });
        if (cancelled) return;
        setSavedAbsences(list);
        setSelected(new Set(list.map((a) => a.teacherId)));
        const reasons = [...new Set(list.map((a) => (a.reason || '').trim()).filter(Boolean))];
        setReason(reasons.length === 1 ? reasons[0] : '');
        setReasonDirty(false);
      } catch (e) {
        if (!cancelled) setError({ title: e.message || 'Failed to load absences for date' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [date]);

  const positions = useMemo(() => {
    const s = new Set(teachers.map((t) => t.position).filter(Boolean));
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [teachers]);

  const subjects = useMemo(() => {
    const s = new Set();
    for (const t of teachers) for (const sub of t.subjects || []) s.add(sub);
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [teachers]);

  const slotsByTeacher = useMemo(() => {
    const map = new Map();
    for (const r of routines) {
      if (r.day !== day) continue;
      if (!map.has(r.teacherId)) map.set(r.teacherId, []);
      map.get(r.teacherId).push(r);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.startTime.localeCompare(b.startTime));
    return map;
  }, [routines, day]);

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const savedByTeacher = useMemo(() => new Map(savedAbsences.map((a) => [a.teacherId, a])), [savedAbsences]);

  // Show active teachers plus any inactive teacher currently selected (so they can be unchecked).
  const visibleTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers
      .filter((t) => t.active || selected.has(t.id))
      .filter((t) => {
        if (onlySelected && !selected.has(t.id)) return false;
        if (positionFilter !== 'ALL' && (t.position || '') !== positionFilter) return false;
        if (subjectFilter !== 'ALL' && !(t.subjects || []).includes(subjectFilter)) return false;
        if (q) {
          const hay = `${t.name} ${t.empId} ${t.position} ${(t.subjects || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [teachers, selected, search, positionFilter, subjectFilter, onlySelected]);

  const visibleIds = useMemo(() => visibleTeachers.map((t) => t.id), [visibleTeachers]);
  const selectedVisibleCount = visibleIds.filter((id) => selected.has(id)).length;
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = selectedVisibleCount > 0 && !allVisibleSelected;
    }
  }, [selectedVisibleCount, allVisibleSelected]);

  const toggleOne = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const selectVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of visibleIds) next.add(id);
      return next;
    });
  };

  const saveOnly = async () => {
    setBusy('save');
    setError(null);
    setSuccess('');
    try {
      const saved = await api.absences.set(date, [...selected], reasonDirty ? reason : undefined);
      setSavedAbsences(saved);
      setSelected(new Set(saved.map((a) => a.teacherId)));
      setReasonDirty(false);
      setSuccess(`Saved ${saved.length} absence${saved.length === 1 ? '' : 's'} for ${formatDateLabel(date)}. Per-teacher reasons were preserved.`);
    } catch (e) {
      setError(formatErrorList(e));
    } finally {
      setBusy(null);
    }
  };

  const saveAndGenerate = async () => {
    setBusy('generate');
    setError(null);
    setSuccess('');
    try {
      await api.absences.set(date, [...selected], reasonDirty ? reason : undefined);
      const plan = await api.assignments.generate(date, [...selected]);
      onPlanGenerated?.(date, plan);
      onDone?.();
    } catch (e) {
      setError(formatErrorList(e));
      setBusy(null);
    }
  };

  const selectedList = useMemo(
    () => [...selected].map((id) => teacherMap.get(id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)),
    [selected, teacherMap]
  );

  return (
    <div>
      {/* TOP STICKY SAVE BAR — always visible right under the fixed h-16 header, never requires scrolling */}
      <div className="sticky top-16 z-20 -mx-4 -mt-5 mb-5 border-b border-slate-700 bg-slate-900/95 shadow-lg shadow-slate-950/50 backdrop-blur sm:-mx-6 sm:-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3.5 pb-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/10 text-rose-400 ring-1 ring-inset ring-rose-500/20">
              <UserX className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-100">Mark absences</h2>
                <span className="badge bg-blue-950/70 text-blue-300 ring-1 ring-inset ring-blue-700/40">{selected.size} selected</span>
              </div>
              <p className="text-xs text-slate-400">{day} · {formatDateLabel(date)}{loading ? ' · loading saved absences…' : ''}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={saveOnly}
              disabled={busy !== null || loading}
            >
              {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {busy === 'save' ? 'Saving…' : 'Save absences'}
            </button>
            <button
              type="button"
              className="btn-primary !px-4 !py-2.5"
              onClick={saveAndGenerate}
              disabled={busy !== null || loading}
              title="Save selected absences and generate proxy suggestions to review"
            >
              {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {busy === 'generate' ? 'Generating proxies…' : 'Save & generate proxies'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 px-4 py-2.5 sm:px-6">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              className="input !py-1.5 !pl-8 text-xs"
              placeholder="Search name, Emp ID, subject…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="input w-auto min-w-[130px] !py-1.5 text-xs" value={positionFilter} onChange={(e) => setPositionFilter(e.target.value)}>
            <option value="ALL">All positions</option>
            {positions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className="input w-auto min-w-[120px] !py-1.5 text-xs" value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)}>
            <option value="ALL">All subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-xs" onClick={selectVisible} title={`Select all ${visibleIds.length} teachers currently shown`}>
            <CheckSquare className="h-3.5 w-3.5" /> Select visible ({visibleIds.length})
          </button>
          <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-xs" onClick={() => setSelected(new Set())} disabled={!selected.size}>
            <Square className="h-3.5 w-3.5" /> Clear all
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
            <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} className="h-3.5 w-3.5 rounded border-slate-600" />
            Selected only
          </label>
          <div className="flex min-w-[200px] flex-1 items-center gap-1.5">
            <input
              className="input !py-1.5 text-xs"
              placeholder="Shared reason (optional — only applies when edited)"
              value={reason}
              onChange={(e) => { setReason(e.target.value); setReasonDirty(true); }}
              title={reasonDirty ? 'This reason will overwrite reasons of all selected absences on Save.' : 'Leave unchanged to preserve each teacher’s saved reason. Type to apply a shared reason.'}
            />
            {reasonDirty && (
              <button type="button" className="badge bg-amber-950/60 text-amber-300 ring-1 ring-inset ring-amber-700/40" title="Applies to all selected teachers on Save">applies to all</button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="alert-error mb-4 flex-col">
          <div className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4 shrink-0" />{error.title}</div>
          {error.lines?.length > 0 && <ul className="list-disc space-y-0.5 pl-6 text-xs">{error.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        </div>
      )}
      {success && (
        <div className="alert-success mb-4 flex items-center justify-between">
          <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />{success}</span>
          <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => onDone?.()}>Go to Assignments →</button>
        </div>
      )}

      {/* Selected chips summary */}
      {selectedList.length > 0 && (
        <div className="card mb-4 p-3">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span>Selected absent teachers ({selectedList.length})</span>
            <span>Click × to remove before saving</span>
          </div>
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {selectedList.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1.5 rounded-full border border-rose-800/40 bg-rose-950/30 px-2.5 py-1 text-xs text-rose-200">
                {t.empId && <span className="font-mono text-[10px] text-rose-300/80">{t.empId}</span>}
                {t.name}
                <button type="button" onClick={() => toggleOne(t.id)} className="rounded-full p-0.5 hover:bg-rose-900/50" aria-label={`Remove ${t.name}`}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Teacher table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th className="table-th w-12 text-center">
                  <input
                    ref={headerCheckRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    className="h-4 w-4 cursor-pointer rounded border-slate-600"
                    aria-label="Toggle all visible teachers"
                  />
                </th>
                <th className="table-th">Emp ID</th>
                <th className="table-th">Teacher</th>
                <th className="table-th">Position</th>
                <th className="table-th">Subjects</th>
                <th className="table-th">Regular on {day?.slice(0, 3)}</th>
                <th className="table-th">Saved note</th>
              </tr>
            </thead>
            <tbody>
              {visibleTeachers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-slate-400">
                    {loading ? 'Loading teachers…' : 'No teachers match the current filters.'}
                  </td>
                </tr>
              ) : visibleTeachers.map((t) => {
                const isSel = selected.has(t.id);
                const daySlots = slotsByTeacher.get(t.id) || [];
                const saved = savedByTeacher.get(t.id);
                return (
                  <tr
                    key={t.id}
                    onClick={() => toggleOne(t.id)}
                    className={`cursor-pointer ${isSel ? 'bg-blue-600/10 hover:bg-blue-600/15' : ''}`}
                  >
                    <td className="table-td text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={() => toggleOne(t.id)}
                        className="h-4 w-4 cursor-pointer rounded border-slate-600"
                        aria-label={`Mark ${t.name} absent`}
                      />
                    </td>
                    <td className="table-td font-mono text-xs font-semibold text-slate-200">{t.empId || <span className="font-sans text-slate-500">—</span>}</td>
                    <td className="table-td">
                      <span className={`font-semibold ${isSel ? 'text-blue-200' : 'text-slate-100'}`}>{t.name}</span>
                      {!t.active && <span className="ml-2 badge bg-slate-800 text-slate-400">Inactive</span>}
                    </td>
                    <td className="table-td text-xs text-slate-300">{t.position || '—'}</td>
                    <td className="table-td">
                      <div className="flex max-w-[220px] flex-wrap gap-1">
                        {(t.subjects || []).slice(0, 3).map((s) => (
                          <span key={s} className="badge bg-slate-800 text-slate-300 ring-1 ring-inset ring-slate-700">{s}</span>
                        ))}
                        {(t.subjects || []).length > 3 && <span className="text-[11px] text-slate-500">+{t.subjects.length - 3}</span>}
                      </div>
                    </td>
                    <td className="table-td">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold tabular-nums text-slate-100">{daySlots.length}</span>
                        <span className="truncate text-xs text-slate-400">
                          {daySlots.slice(0, 3).map((r) => `${r.className} ${r.startTime}`).join(' · ')}
                          {daySlots.length > 3 ? ` +${daySlots.length - 3}` : ''}
                        </span>
                      </div>
                    </td>
                    <td className="table-td text-xs text-slate-400">{saved?.reason || (isSel ? <span className="text-blue-300">Newly selected</span> : '—')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-500">
          <span>Showing {visibleTeachers.length} teachers · Click a row to toggle absence</span>
          <button type="button" className="font-semibold text-blue-400 hover:text-blue-300" onClick={saveAndGenerate} disabled={busy !== null || loading}>
            Save & generate proxies ↑
          </button>
        </div>
      </div>
    </div>
  );
}
