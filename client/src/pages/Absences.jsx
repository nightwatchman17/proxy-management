import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Save, Sparkles, CheckSquare, Square, X, AlertCircle,
  Loader2, UserX, CheckCircle2, CalendarClock, Clock3, Eye, ArrowRight,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { formatDateLabel, formatErrorList, DAY_FROM_DATE } from '../utils/format.js';
import { ABSENCE_TYPES, normalizeAbsenceType } from '../services/domain.js';
import { useAuth } from '../auth/AuthContext.jsx';

const TYPE_META = {
  'Absent': { Icon: UserX, className: 'border-rose-200 bg-rose-50 text-rose-700', active: 'border-rose-500 bg-rose-700 text-white ring-rose-300' },
  'Early Leave': { Icon: CalendarClock, className: 'border-amber-200 bg-amber-50 text-amber-700', active: 'border-amber-600 bg-amber-700 text-white ring-amber-300' },
  'Late Coming': { Icon: Clock3, className: 'border-sky-200 bg-sky-50 text-sky-700', active: 'border-sky-500 bg-sky-700 text-white ring-sky-300' },
};

export default function Absences({ date, onDone, onPlanGenerated }) {
  const { canEdit } = useAuth();
  const [teachers, setTeachers] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [savedAbsences, setSavedAbsences] = useState([]);
  // Map<teacherId, 'Absent'|'Early Leave'|'Late Coming'> — any entry = selected
  const [types, setTypes] = useState(() => new Map());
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
        const map = new Map();
        for (const a of list) {
          map.set(a.teacherId, normalizeAbsenceType(a.type));
        }
        setTypes(map);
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

  // Show active teachers plus any inactive teacher currently selected (so they can be unchecked).
  const visibleTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers
      .filter((t) => t.active || types.has(t.id))
      .filter((t) => {
        if (onlySelected && !types.has(t.id)) return false;
        if (positionFilter !== 'ALL' && (t.position || '') !== positionFilter) return false;
        if (subjectFilter !== 'ALL' && !(t.subjects || []).includes(subjectFilter)) return false;
        if (q) {
          const hay = `${t.name} ${t.empId} ${t.position} ${(t.subjects || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [teachers, types, search, positionFilter, subjectFilter, onlySelected]);

  const visibleIds = useMemo(() => visibleTeachers.map((t) => t.id), [visibleTeachers]);
  const selectedVisibleCount = visibleIds.filter((id) => types.has(id)).length;
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = selectedVisibleCount > 0 && !allVisibleSelected;
    }
  }, [selectedVisibleCount, allVisibleSelected]);

  // Set (or clear) a teacher's absence type. Clicking the active type clears it.
  const setType = (id, type) => {
    if (!canEdit) return;
    setTypes((prev) => {
      const next = new Map(prev);
      if (next.get(id) === type) next.delete(id);
      else next.set(id, type);
      return next;
    });
  };

  const toggleAllVisible = () => {
    if (!canEdit) return;
    setTypes((prev) => {
      const next = new Map(prev);
      if (allVisibleSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.set(id, 'Absent');
      }
      return next;
    });
  };

  const selectVisible = () => {
    if (!canEdit) return;
    setTypes((prev) => {
      const next = new Map(prev);
      for (const id of visibleIds) next.set(id, 'Absent');
      return next;
    });
  };

  const buildEntries = () => [...types.entries()].map(([teacherId, type]) => ({ teacherId, type }));

  const saveOnly = async () => {
    if (!canEdit) return;
    setBusy('save');
    setError(null);
    setSuccess('');
    try {
      const saved = await api.absences.set(date, buildEntries(), reasonDirty ? reason : undefined);
      setSavedAbsences(saved);
      setTypes(new Map(saved.map((a) => [a.teacherId, normalizeAbsenceType(a.type)])));
      setReasonDirty(false);
      setSuccess(`Saved ${saved.length} absence record${saved.length === 1 ? '' : 's'} for ${formatDateLabel(date)}. Per-teacher reasons were preserved.`);
    } catch (e) {
      setError(formatErrorList(e));
    } finally {
      setBusy(null);
    }
  };

  const saveAndGenerate = async () => {
    if (!canEdit) return;
    setBusy('generate');
    setError(null);
    setSuccess('');
    try {
      await api.absences.set(date, buildEntries(), reasonDirty ? reason : undefined);
      const plan = await api.assignments.generate(date, [...types.keys()]);
      onPlanGenerated?.(date, plan);
      onDone?.();
    } catch (e) {
      setError(formatErrorList(e));
      setBusy(null);
    }
  };

  const selectedList = useMemo(() => {
    return [...types.entries()].map(([id, type]) => ({ teacher: teacherMap.get(id), type })).filter((x) => x.teacher);
  }, [types, teacherMap]);

  return (
    <div>
      {/* TOP STICKY SAVE BAR */}
      <div className="sticky top-16 z-20 -mx-4 -mt-5 mb-5 border-b border-[#d6c3a7] bg-[#fbf6ee] shadow-[0_10px_24px_-14px_rgba(59,38,20,0.28)] sm:-mx-6 sm:-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3.5 pb-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200">
              <UserX className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-800">{canEdit ? 'Mark absences' : 'Saved absences'}</h2>
                <span className="badge bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200">{types.size} {canEdit ? 'selected' : 'recorded'}</span>
              </div>
              <p className="text-xs text-slate-600">{day} · {formatDateLabel(date)}{loading ? ' · loading saved absences…' : ''}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!canEdit ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
                <Eye className="h-3.5 w-3.5" /> Read-only · Only developer can edit absences
              </span>
            ) : (
            <>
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
              title="Save selected absences (with types) and generate proxy suggestions to review"
            >
              {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {busy === 'generate' ? 'Generating proxies…' : 'Save & generate proxies'}
            </button>
            </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-2.5 sm:px-6">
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
          {canEdit && (
            <>
              <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-xs" onClick={selectVisible} title={`Select all ${visibleIds.length} teachers currently shown (as Absent)`}>
                <CheckSquare className="h-3.5 w-3.5" /> Select visible ({visibleIds.length})
              </button>
              <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-xs" onClick={() => setTypes(new Map())} disabled={!types.size}>
                <Square className="h-3.5 w-3.5" /> Clear all
              </button>
            </>
          )}
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} className="h-3.5 w-3.5 rounded border-slate-200" />
            {canEdit ? 'Selected only' : 'Absent only'}
          </label>
          {canEdit && (
          <div className="flex min-w-[200px] flex-1 items-center gap-1.5">
            <input
              className="input !py-1.5 text-xs"
              placeholder="Shared reason (optional — only applies when edited)"
              value={reason}
              onChange={(e) => { setReason(e.target.value); setReasonDirty(true); }}
              title={reasonDirty ? 'This reason will overwrite reasons of all selected absences on Save.' : 'Leave unchanged to preserve each teacher’s saved reason. Type to apply a shared reason.'}
            />
            {reasonDirty && (
              <button type="button" className="badge bg-amber-100 text-amber-700 ring-1 ring-inset ring-amber-200" title="Applies to all selected teachers on Save">applies to all</button>
            )}
          </div>
          )}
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

      {/* Selected chips summary with type */}
      {selectedList.length > 0 && (
        <div className="card mb-4 p-3">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-600">
            <span>
              {canEdit
                ? `Selected teachers (${selectedList.length}) — click a type to change, click active again to clear`
                : `Absent / leave teachers (${selectedList.length}) on ${formatDateLabel(date)}`}
            </span>
            {canEdit && <span>Click × to remove before saving</span>}
          </div>
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {selectedList.map(({ teacher, type }) => {
              const meta = TYPE_META[type];
              return (
                <span key={teacher.id} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${meta.className}`}>
                  {teacher.empId && <span className="font-mono text-xs font-medium">{teacher.empId}</span>}
                  {teacher.name}
                  <span className="font-bold">{type === 'Absent' ? 'Absent' : type === 'Early Leave' ? 'EL' : 'LC'}</span>
                  {canEdit && (
                    <button type="button" onClick={() => setType(teacher.id, type)} className="rounded-full p-0.5 hover:bg-black/10" aria-label={`Clear ${teacher.name}`}>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Teacher table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                {canEdit && (
                  <th className="table-th w-12 text-center">
                    <input
                      ref={headerCheckRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAllVisible}
                      className="h-4 w-4 cursor-pointer rounded border-slate-200"
                      aria-label="Toggle all visible teachers"
                    />
                  </th>
                )}
                <th className="table-th">Emp ID</th>
                <th className="table-th">Teacher</th>
                <th className="table-th">Position</th>
                <th className="table-th">Subjects</th>
                <th className="table-th">Regular on {day?.slice(0, 3)}</th>
                <th className="table-th">Type</th>
              </tr>
            </thead>
            <tbody>
              {visibleTeachers.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="py-12 text-center text-sm text-slate-500">
                    {loading ? 'Loading teachers…' : 'No teachers match the current filters.'}
                  </td>
                </tr>
              ) : visibleTeachers.map((t) => {
                const type = types.get(t.id);
                const daySlots = slotsByTeacher.get(t.id) || [];
                return (
                  <tr
                    key={t.id}
                    className={canEdit ? `cursor-pointer ${type ? 'bg-blue-50 hover:bg-blue-100/80' : ''}` : (type ? 'bg-blue-50/60' : '')}
                    onClick={canEdit ? () => { if (type) setType(t.id, type); } : undefined}
                  >
                    {canEdit && (
                      <td className="table-td text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={Boolean(type)}
                          onChange={() => (type ? setType(t.id, type) : setType(t.id, 'Absent'))}
                          className="h-4 w-4 cursor-pointer rounded border-slate-200"
                          aria-label={`Mark ${t.name}`}
                        />
                      </td>
                    )}
                    <td className="table-td font-mono text-xs font-semibold text-slate-700">{t.empId || <span className="font-sans text-slate-500">—</span>}</td>
                    <td className="table-td">
                      <span className={`font-semibold ${type ? 'text-blue-800' : 'text-slate-800'}`}>{t.name}</span>
                      {!t.active && <span className="ml-2 badge bg-slate-100 text-slate-500">Inactive</span>}
                    </td>
                    <td className="table-td text-xs text-slate-600">{t.position || '—'}</td>
                    <td className="table-td">
                      <div className="flex max-w-[200px] flex-wrap gap-1">
                        {(t.subjects || []).slice(0, 3).map((s) => (
                          <span key={s} className="badge bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200">{s}</span>
                        ))}
                        {(t.subjects || []).length > 3 && <span className="text-xs text-slate-600">+{t.subjects.length - 3}</span>}
                      </div>
                    </td>
                    <td className="table-td">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold tabular-nums text-slate-800">{daySlots.length}</span>
                        <span className="truncate text-xs text-slate-600">
                          {daySlots.slice(0, 3).map((r) => `${r.className} ${r.startTime}`).join(' · ')}
                          {daySlots.length > 3 ? ` +${daySlots.length - 3}` : ''}
                        </span>
                      </div>
                    </td>
                    <td className="table-td">
                      {canEdit ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          {ABSENCE_TYPES.map((tname) => {
                            const meta = TYPE_META[tname];
                            const Icon = meta.Icon;
                            const active = type === tname;
                            return (
                              <button
                                key={tname}
                                type="button"
                                onClick={() => setType(t.id, tname)}
                                title={tname}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold transition-colors ${
                                  active ? meta.active : `${meta.className} hover:opacity-80`
                                }`}
                              >
                                <Icon className="h-3 w-3" />
                                <span className="hidden lg:inline">{tname}</span>
                                <span className="lg:hidden">{tname === 'Absent' ? 'A' : tname === 'Early Leave' ? 'EL' : 'LC'}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : type ? (
                        (() => {
                          const meta = TYPE_META[type] || TYPE_META.Absent;
                          const Icon = meta.Icon;
                          return (
                            <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold ${meta.className}`}>
                              <Icon className="h-3.5 w-3.5" /> {type}
                            </span>
                          );
                        })()
                      ) : (
                        <span className="text-xs text-slate-500">Present</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-slate-600">
          <span>
            {canEdit
              ? `Showing ${visibleTeachers.length} teachers · Pick a type per teacher (click active again to clear)`
              : `Showing ${visibleTeachers.length} teachers · Read-only view of saved records`}
          </span>
          {canEdit ? (
            <button type="button" className="font-semibold text-blue-600 hover:text-blue-700" onClick={saveAndGenerate} disabled={busy !== null || loading}>
              Save & generate proxies ↑
            </button>
          ) : (
            <button type="button" className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700" onClick={() => onDone?.()}>
              View proxy assignments <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
