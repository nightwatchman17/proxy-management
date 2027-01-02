import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, AlertTriangle, Info, Plus, Trash2, X, ArrowLeft, ShieldCheck, Check,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { findRoutineShiftPeriod, planTeacherRoutineChanges } from '../services/domain.js';
import timeMap from '../data/timeMap.json';
import Modal from './Modal.jsx';
import { todayLocalISO } from '../utils/format.js';
import {
  ALL_DAYS_LIST, DAY_SHORT, WORK_DAYS_LIST, formatCompactRange, resolvePeriodTimeMap,
} from '../utils/routineUi.js';

const PERIODS_BASE = [1, 2, 3, 4, 5, 6, 7];

function describeChange(before, after) {
  const parts = [];
  if (before.day !== after.day) parts.push(`Day ${before.day} → ${after.day}`);
  if (before.periodLabel !== after.periodLabel) parts.push(`${before.periodLabel || 'Period'} → ${after.periodLabel}`);
  const bClass = `${before.className}${before.section ? ` ${before.section}` : ''}`;
  const aClass = `${after.className}${after.section ? ` ${after.section}` : ''}`;
  if (bClass !== aClass) parts.push(`Class ${bClass} → ${aClass}`);
  if (before.startTime !== after.startTime || before.endTime !== after.endTime) {
    parts.push(`Time ${before.startTime}–${before.endTime} → ${after.startTime}–${after.endTime}`);
  }
  if (before.subject !== after.subject) parts.push(`Subject ${before.subject} → ${after.subject}`);
  if (before.version !== after.version) parts.push(`Version ${before.version} → ${after.version}`);
  if ((before.room || '') !== (after.room || '')) parts.push(`Room ${before.room || '—'} → ${after.room || '—'}`);
  return parts.join(' · ') || 'Details updated';
}

function entryToDraftRow(e, version, blockSubject) {
  return {
    existingId: e.existingId || undefined,
    day: e.day,
    period: e.period,
    periodLabel: `Period ${e.period}`,
    version: String(version || '').trim(),
    className: String(e.className || '').trim(),
    section: String(e.section || '').trim(),
    subject: String(e.subject || '').trim() || String(blockSubject || '').trim(),
    startTime: String(e.startTime || '').trim(),
    endTime: String(e.endTime || '').trim(),
    room: String(e.room || '').trim(),
  };
}

export default function RoutineEditorModal({
  init,
  teachers,
  routines,
  allBlocks,
  onClose,
  onSaved,
  onSwitchToBlock,
}) {
  const [mode] = useState(init.mode || 'edit');
  const [originalSlots] = useState(() => (init.originalSlots || []).map((s) => ({ ...s })));
  const originalIdsSet = useMemo(() => new Set(originalSlots.map((s) => s.id)), [originalSlots]);

  const [teacherId, setTeacherId] = useState(init.teacherId || '');
  const [version, setVersion] = useState(init.version || 'NDMSC');
  const [shift] = useState(init.shift || 'U');
  const [subject, setSubject] = useState(init.subject || '');
  const [showWeekend, setShowWeekend] = useState(() =>
    (init.originalSlots || []).some((s) => s.day === 'Friday' || s.day === 'Saturday')
    || init.focusCell?.day === 'Friday'
    || init.focusCell?.day === 'Saturday'
  );
  const [entries, setEntries] = useState(() => (init.originalSlots || []).map((s, idx) => {
    const { period } = findRoutineShiftPeriod(s, timeMap);
    return {
      key: `init_${idx}`,
      existingId: s.id,
      day: s.day,
      period: period || 1,
      className: s.className || '',
      section: s.section || '',
      subject: s.subject || '',
      startTime: s.startTime || '',
      endTime: s.endTime || '',
      room: s.room || '',
    };
  }));
  const [selectedCell, setSelectedCell] = useState(init.focusCell || { day: 'Sunday', period: 1 });

  const [step, setStep] = useState('edit'); // 'edit' | 'review'
  const [reviewData, setReviewData] = useState(null); // { plan, beforeById }
  const [confirmWarnings, setConfirmWarnings] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [error, setError] = useState('');

  const keySeqRef = useRef(originalSlots.length + 1);
  const nextKey = () => `k_${keySeqRef.current++}`;
  const contentRef = useRef(null);
  const todayISO = todayLocalISO();

  useEffect(() => {
    const scroller = contentRef.current?.closest('.overflow-y-auto');
    if (scroller) scroller.scrollTop = 0;
  }, [step]);

  const selectedTeacher = useMemo(() => teachers.find((t) => t.id === teacherId) || null, [teachers, teacherId]);
  const teacherAllSlots = useMemo(() => routines.filter((r) => r.teacherId === teacherId), [routines, teacherId]);

  const days = useMemo(() => {
    const base = showWeekend ? ALL_DAYS_LIST : WORK_DAYS_LIST;
    const extra = entries.map((e) => e.day).filter((d) => !base.includes(d));
    return [...base, ...new Set(extra)];
  }, [showWeekend, entries]);

  const periods = useMemo(() => {
    const set = new Set(PERIODS_BASE);
    for (const e of entries) if (Number.isInteger(e.period) && e.period >= 1) set.add(e.period);
    return [...set].sort((a, b) => a - b);
  }, [entries]);

  const cellMap = useMemo(() => {
    const map = {};
    for (const e of entries) {
      if (!map[e.day]) map[e.day] = {};
      if (!map[e.day][e.period]) map[e.day][e.period] = [];
      map[e.day][e.period].push(e);
    }
    return map;
  }, [entries]);

  const draftSlots = useMemo(
    () => entries.filter((e) => String(e.className || '').trim() !== '').map((e) => entryToDraftRow(e, version, subject)),
    [entries, version, subject],
  );

  const livePlan = useMemo(
    () => planTeacherRoutineChanges({
      teacherId,
      originalSlots,
      draftSlots,
      otherTeacherSlots: teacherAllSlots,
      teachers,
      assignments: [],
      referenceDate: todayISO,
    }),
    [teacherId, originalSlots, draftSlots, teacherAllSlots, teachers, todayISO],
  );

  const subjectOptions = useMemo(() => {
    const set = new Set(originalSlots.map((s) => s.subject).filter(Boolean));
    for (const t of teachers) for (const s of (t.subjects || [])) set.add(s);
    return [...set].filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [teachers, originalSlots]);

  const existingSameGroupBlock = useMemo(
    () => (mode === 'create'
      ? allBlocks.find((b) => b.teacherId === teacherId && b.version === version && b.shift === shift) || null
      : null),
    [allBlocks, teacherId, version, shift, mode],
  );

  const originalSlotsWithPeriod = useMemo(
    () => originalSlots.map((s) => ({
      period: findRoutineShiftPeriod(s, timeMap).period || 1,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
    [originalSlots],
  );

  const periodTimeMap = useMemo(
    () => resolvePeriodTimeMap(originalSlotsWithPeriod, periods, shift),
    [originalSlotsWithPeriod, periods, shift],
  );

  const totalChanges = livePlan.stats.createCount + livePlan.stats.updateCount + livePlan.stats.deleteCount;

  const updateEntry = (key, patch) => {
    setEntries((prev) => prev.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  };

  const removeEntry = (key) => {
    setEntries((prev) => prev.filter((e) => e.key !== key));
  };

  const defaultTimesFor = (period) => periodTimeMap[period] || timeMap.U[String(period)] || ['09:00', '09:40'];

  const addBlankEntryAt = (day, period) => {
    const p = Number(period);
    const pair = defaultTimesFor(p);
    const freshKey = nextKey();
    setEntries((prev) => [...prev, {
      key: freshKey,
      existingId: null,
      day,
      period: p,
      className: '',
      section: '',
      subject: subject.trim(),
      startTime: pair[0],
      endTime: pair[1],
      room: '',
    }]);
    setSelectedCell({ day, period: p });
  };

  const handleCellInput = (day, period, idx, value) => {
    const p = Number(period);
    const freshKey = nextKey();
    const pair = defaultTimesFor(p);
    setEntries((prev) => {
      const cellItems = prev.filter((e) => e.day === day && e.period === p);
      const target = cellItems[idx];
      if (!target) {
        if (!value) return prev;
        return [...prev, {
          key: freshKey,
          existingId: null,
          day,
          period: p,
          className: value,
          section: '',
          subject: subject.trim(),
          startTime: pair[0],
          endTime: pair[1],
          room: '',
        }];
      }
      return prev.map((e) => (e.key === target.key ? { ...e, className: value } : e));
    });
    setSelectedCell({ day, period: p });
  };

  const handleTeacherChange = (newTeacherId) => {
    setTeacherId(newTeacherId);
    if (mode === 'create') {
      const t = teachers.find((x) => x.id === newTeacherId);
      if (t?.subjects?.length) {
        setSubject(t.subjects[0]);
        setEntries((prev) => prev.map((e) => ({ ...e, subject: t.subjects[0] })));
      }
    }
  };

  const goToReview = async () => {
    if (!livePlan.ok) return;
    setReviewLoading(true);
    setError('');
    try {
      // Read fresh teacher slots + assignments from repository so review counts are accurate.
      const [freshTeacherRoutines, freshAssignments] = await Promise.all([
        api.routines.list({ teacherId }),
        api.assignments.list({ teacherId }),
      ]);
      const currentById = new Map(freshTeacherRoutines.map((r) => [r.id, r]));
      const freshOriginal = originalSlots.map((s) => currentById.get(s.id)).filter(Boolean);
      const beforeById = new Map(freshOriginal.map((s) => [s.id, s]));
      const cleanDraft = draftSlots.filter((d) => !d.existingId || currentById.has(d.existingId));
      const plan = planTeacherRoutineChanges({
        teacherId,
        originalSlots: freshOriginal,
        draftSlots: cleanDraft,
        otherTeacherSlots: freshTeacherRoutines.filter((r) => !originalIdsSet.has(r.id)),
        teachers,
        assignments: freshAssignments,
        referenceDate: todayISO,
      });
      setReviewData({ plan, beforeById });
      setConfirmWarnings(false);
      setStep('review');
    } catch (e) {
      setError(e?.message || 'Could not prepare change review');
    } finally {
      setReviewLoading(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!reviewData?.plan?.ok) return;
    const plan = reviewData.plan;
    setSaving(true);
    setError('');
    try {
      const upserts = [
        ...plan.updates.map((u) => ({ ...u, id: u.id })),
        ...plan.creates.map((c) => ({ ...c, id: null })),
      ];
      const result = await api.routines.applyTeacherChanges({
        teacherId,
        upserts,
        deleteIds: plan.deletes,
      });
      onSaved(result, { teacherName: selectedTeacher?.name || '' });
    } catch (e) {
      setError(e?.message || 'Failed to save routine changes. Nothing was partially saved.');
      setSaving(false);
    }
  };

  const selectedEntries = (cellMap[selectedCell.day]?.[selectedCell.period]) || [];
  const selectedPeriodBell = periodTimeMap[selectedCell.period];

  const inputCellCls = 'w-full min-w-0 rounded border border-slate-500/80 bg-[#253244] px-1.5 py-1 text-center text-xs font-bold text-slate-50 placeholder:font-normal placeholder:text-slate-500 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400';
  const detailInputCls = 'input !px-2.5 !py-1.5 !text-xs';

  const renderList = (items, max = 24) => {
    const shown = items.slice(0, max);
    const more = items.length - shown.length;
    return (
      <>
        <ul className="mt-1.5 space-y-1 text-xs text-slate-100">
          {shown.map((it, i) => <li key={i} className="leading-snug">{it}</li>)}
        </ul>
        {more > 0 && <p className="mt-1 text-xs text-slate-300">…and {more} more</p>}
      </>
    );
  };

  const footer = step === 'edit' ? (
    <>
      <div className="mr-auto text-xs font-medium text-slate-200">
        {livePlan.ok
          ? <span><span className="text-emerald-300">+{livePlan.stats.createCount} added</span> · <span className="text-blue-300">{livePlan.stats.updateCount} updated</span> · <span className="text-amber-300">{livePlan.stats.deleteCount} removed</span></span>
          : <span className="text-red-300">{livePlan.errors.length} issue(s) to fix</span>}
      </div>
      <button type="button" className="btn-secondary" onClick={onClose} disabled={saving || reviewLoading}>Cancel</button>
      <button
        type="button"
        className="btn-primary"
        onClick={goToReview}
        disabled={!livePlan.ok || totalChanges === 0 || reviewLoading || saving}
        title={!livePlan.ok ? 'Fix highlighted validation issues first' : totalChanges === 0 ? 'No routine changes yet' : 'Review exact additions, updates and removals'}
      >
        {reviewLoading ? 'Checking…' : 'Review changes'}
      </button>
    </>
  ) : (
    <>
      <div className="mr-auto text-xs text-slate-300">Atomic save · only {selectedTeacher?.name || 'this teacher'} is affected</div>
      <button type="button" className="btn-secondary" onClick={() => { setStep('edit'); setError(''); }} disabled={saving}>
        <ArrowLeft className="h-4 w-4" /> Back to edit
      </button>
      <button
        type="button"
        className="btn-primary"
        onClick={handleConfirmSave}
        disabled={saving || !reviewData?.plan?.ok || (reviewData?.plan?.warnings.length > 0 && !confirmWarnings)}
      >
        <Check className="h-4 w-4" /> {saving ? 'Saving…' : 'Confirm & save routine'}
      </button>
    </>
  );

  return (
    <Modal
      open
      onClose={() => { if (!saving && !reviewLoading) onClose(); }}
      size="2xl"
      title={mode === 'edit' ? `Edit routine — ${selectedTeacher?.name || 'Teacher'}` : 'Add routine'}
      subtitle="Type a class in a cell (e.g. 8B). Leave blank for a free period — clearing a filled cell removes it when you save."
      footer={footer}
    >
      <div ref={contentRef} className="space-y-4">
        {error && (
          <div className="alert-error justify-between">
            <div className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /><span>{error}</span></div>
            <button type="button" onClick={() => setError('')} className="text-red-200 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
        )}

        {step === 'edit' && (
          <>
            {/* Block meta fields */}
            <div className="rounded-lg border border-slate-600/60 bg-[#253244] p-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <label className="label">Teacher</label>
                  {mode === 'edit' ? (
                    <div className="rounded-lg border border-slate-600 bg-[#1e293b] px-3.5 py-2.5 text-sm font-semibold text-slate-100">
                      {selectedTeacher?.name || teacherId}
                      {selectedTeacher?.empId && (
                        <span className="ml-2 text-xs font-normal text-slate-300">Emp ID {selectedTeacher.empId}</span>
                      )}
                    </div>
                  ) : (
                    <select className="input" value={teacherId} onChange={(e) => handleTeacherChange(e.target.value)}>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>{t.empId ? `${t.empId} · ` : ''}{t.name}{!t.active ? ' (inactive)' : ''}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="lg:col-span-2">
                  <label className="label">School</label>
                  <select className="input" value={version} onChange={(e) => setVersion(e.target.value)}>
                    <option value="NDMSC">NDMSC</option>
                    <option value="JIDSC">JIDSC</option>
                    {!['NDMSC', 'JIDSC'].includes(version) && <option value={version}>{version}</option>}
                  </select>
                </div>

                <div className="lg:col-span-5">
                  <label className="label">Subject</label>
                  <input
                    className="input"
                    list="routine-block-subject-options"
                    value={subject}
                    placeholder="e.g. English"
                    onChange={(e) => {
                      const v = e.target.value;
                      setSubject(v);
                      setEntries((prev) => prev.map((en) => ({ ...en, subject: v })));
                    }}
                  />
                  <datalist id="routine-block-subject-options">
                    {subjectOptions.map((s) => <option key={s} value={s} />)}
                  </datalist>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-200">
                  <input type="checkbox" checked={showWeekend} onChange={(e) => setShowWeekend(e.target.checked)} className="h-4 w-4 accent-blue-600" />
                  Show Friday &amp; Saturday columns
                </label>
                <span>Tip: click the <Plus className="inline h-3 w-3" /> under a cell to put more than one class in the same period.</span>
              </div>

              {mode === 'create' && existingSameGroupBlock && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-600/60 bg-amber-950/50 px-3 py-2 text-xs text-amber-100">
                  <span>
                    {selectedTeacher?.name} already has a {version} routine ({existingSameGroupBlock.count} classes). Saving here adds classes alongside it rather than replacing it.
                  </span>
                  <button
                    type="button"
                    className="btn-secondary !px-2.5 !py-1 !text-xs"
                    onClick={() => onSwitchToBlock(existingSameGroupBlock)}
                  >
                    Edit existing routine instead
                  </button>
                </div>
              )}
            </div>

            {/* Validation & overlap feedback (live) */}
            {!livePlan.ok && (
              <div className="rounded-lg border border-red-700 bg-red-950/80 px-4 py-3 text-sm text-red-100">
                <div className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4" /> Please fix these issues before saving ({livePlan.errors.length})</div>
                <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto pl-6 text-xs list-disc">
                  {livePlan.errors.slice(0, 12).map((m, i) => <li key={i}>{m}</li>)}
                </ul>
                {livePlan.errors.length > 12 && <p className="mt-1 text-xs">…and {livePlan.errors.length - 12} more</p>}
              </div>
            )}

            {livePlan.ok && livePlan.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-600/80 bg-amber-950/60 px-4 py-3 text-sm text-amber-100">
                <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Time overlap warning ({livePlan.warnings.length})</div>
                <p className="mt-1 text-xs text-amber-200/90">This teacher has classes with overlapping times. Review before saving.</p>
                <ul className="mt-1.5 max-h-28 space-y-0.5 overflow-y-auto text-xs">
                  {livePlan.warnings.slice(0, 8).map((w, i) => <li key={i}>• {w}</li>)}
                </ul>
                {livePlan.warnings.length > 8 && <p className="mt-1 text-xs">…and {livePlan.warnings.length - 8} more</p>}
              </div>
            )}

            {/* Editable Excel grid */}
            <div className="overflow-x-auto rounded-lg border border-slate-500 bg-[#1e293b]">
              <table className="w-full min-w-[800px] table-fixed border-collapse text-center">
                <colgroup>
                  <col style={{ width: '34px' }} />
                  <col style={{ width: '98px' }} />
                  {days.map((d) => <col key={d} />)}
                </colgroup>
                <tbody>
                  <tr>
                    <th
                      rowSpan={2 + periods.length}
                      title={`Block subject: ${subject || '—'}`}
                      className="border border-slate-500 bg-[#334155] px-1 py-2 text-xs font-bold uppercase tracking-wider text-slate-100 align-middle"
                    >
                      <span className="inline-block [writing-mode:vertical-rl] rotate-180 max-h-[260px] overflow-hidden text-ellipsis">
                        {subject || 'Subject'}
                      </span>
                    </th>
                    <th colSpan={1 + days.length} className="border border-slate-500 bg-[#2e3c51] px-3 py-2 text-center">
                      <div className="text-sm font-bold text-white">{selectedTeacher?.name || 'Teacher'}</div>
                      <div className="text-xs font-normal text-slate-300">Click a cell to select it; type class names directly below.</div>
                    </th>
                  </tr>
                  <tr>
                    <th className="border border-slate-500 bg-[#334155] px-1 py-1.5 text-xs font-bold text-slate-100">*</th>
                    {days.map((d) => (
                      <th key={d} title={d} className="border border-slate-500 bg-[#334155] px-1 py-1.5 text-xs font-bold text-slate-100">
                        {DAY_SHORT[d] || d}
                      </th>
                    ))}
                  </tr>
                  {periods.map((p) => {
                    const rowPair = periodTimeMap[p];
                    return (
                      <tr key={p}>
                        <th className="border border-slate-500 bg-[#273449] px-1 py-1 align-middle" title={rowPair ? `${rowPair[0]}–${rowPair[1]}` : `Period ${p}`}>
                          <span className="block text-xs font-bold text-slate-100">{p}</span>
                          {rowPair && <span className="block whitespace-nowrap text-xs font-normal text-slate-300">{formatCompactRange(rowPair[0], rowPair[1])}</span>}
                        </th>
                        {days.map((d) => {
                          const items = cellMap[d]?.[p] || [];
                          const renderCount = Math.max(1, items.length);
                          const isSelected = selectedCell.day === d && selectedCell.period === p;
                          const hasClearedExisting = items.some((en) => en.existingId && !en.className.trim());
                          return (
                            <td
                              key={d}
                              onClick={() => setSelectedCell({ day: d, period: p })}
                              className={`cursor-text border border-slate-500 p-1 align-middle transition-colors ${isSelected ? 'bg-blue-950/40 outline outline-2 -outline-offset-2 outline-blue-400' : 'hover:bg-slate-700/30'} ${hasClearedExisting ? 'bg-amber-950/30' : ''}`}
                            >
                              <div className="space-y-1">
                                {Array.from({ length: renderCount }, (_, idx) => {
                                  const en = items[idx];
                                  const val = en ? en.className : '';
                                  return (
                                    <div key={`${d}-${p}-wrap-${idx}`} className="flex items-center gap-0.5">
                                      <input
                                        key={`cell-inp-${d}-${p}-${idx}`}
                                        value={val}
                                        placeholder="—"
                                        aria-label={`${d} Period ${p} class ${idx + 1}`}
                                        title={en?.existingId && !val.trim() ? 'Cleared: this slot will be removed when you save' : `${d} Period ${p}`}
                                        onFocus={() => setSelectedCell({ day: d, period: p })}
                                        onChange={(e) => handleCellInput(d, p, idx, e.target.value)}
                                        className={`${inputCellCls} ${en?.existingId && !val.trim() ? '!border-amber-400 !bg-amber-950/50 !text-amber-100' : ''}`}
                                      />
                                      {items.length > 1 && en && (
                                        <button
                                          type="button"
                                          onClick={(ev) => { ev.stopPropagation(); removeEntry(en.key); }}
                                          title="Remove this class from cell"
                                          className="flex h-5 w-4 shrink-0 items-center justify-center rounded text-slate-300 hover:bg-red-900/60 hover:text-red-100"
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    onClick={(ev) => { ev.stopPropagation(); addBlankEntryAt(d, p); }}
                                    title="Add another class in this same period (parallel)"
                                    className="inline-flex items-center rounded px-1 py-0.5 text-xs font-semibold text-slate-400 hover:bg-slate-700 hover:text-white"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Selected cell detail editor */}
            <div className="rounded-lg border border-slate-500/80 bg-[#253244] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-white">
                    Selected cell: {selectedCell.day} · Period {selectedCell.period}
                    {selectedPeriodBell && <span className="ml-2 font-normal text-slate-300">({selectedPeriodBell[0]}–{selectedPeriodBell[1]})</span>}
                  </h4>
                  <p className="text-xs text-slate-300">Edit class, subject, section, room, exact times, or remove a slot here.</p>
                </div>
                <button type="button" className="btn-secondary !px-3 !py-1.5 !text-xs" onClick={() => addBlankEntryAt(selectedCell.day, selectedCell.period)}>
                  <Plus className="h-3.5 w-3.5" /> Add class in this period
                </button>
              </div>

              {selectedEntries.length === 0 ? (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-slate-500 px-3 py-3">
                  <span className="text-xs text-slate-300">This period is currently free. Add a class:</span>
                  <div className="w-32">
                    <input
                      className="input !px-2.5 !py-1.5 !text-xs font-bold"
                      placeholder="e.g. 8B"
                      aria-label={`Add class for ${selectedCell.day} Period ${selectedCell.period}`}
                      value=""
                      onChange={(e) => handleCellInput(selectedCell.day, selectedCell.period, 0, e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {selectedEntries.map((en) => (
                    <div key={en.key} className="rounded-lg border border-slate-600/60 bg-[#1e293b] p-3 space-y-2">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 items-end">
                        <div className="col-span-1 sm:col-span-3">
                          <label className="label !mb-1">Class</label>
                          <input className={detailInputCls} value={en.className} placeholder="e.g. 8B" onChange={(e) => updateEntry(en.key, { className: e.target.value })} />
                        </div>
                        <div className="col-span-1 sm:col-span-3">
                          <label className="label !mb-1">Subject</label>
                          <input className={detailInputCls} list="routine-block-subject-options" value={en.subject} placeholder={subject} onChange={(e) => updateEntry(en.key, { subject: e.target.value })} />
                        </div>
                        <div className="col-span-1 sm:col-span-2">
                          <label className="label !mb-1">Section</label>
                          <input className={detailInputCls} value={en.section} onChange={(e) => updateEntry(en.key, { section: e.target.value })} />
                        </div>
                        <div className="col-span-1 sm:col-span-2">
                          <label className="label !mb-1">Room</label>
                          <input className={detailInputCls} value={en.room} onChange={(e) => updateEntry(en.key, { room: e.target.value })} />
                        </div>
                        <div className="col-span-2 sm:col-span-2 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            className="btn-danger !px-2.5 !py-1.5 !text-xs"
                            onClick={() => removeEntry(en.key)}
                            title="Remove this slot from draft (applied on save)"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remove
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 items-end">
                        <div className="col-span-1 sm:col-span-3">
                          <label className="label !mb-1">Start time</label>
                          <input type="time" className={detailInputCls} value={en.startTime} onChange={(e) => updateEntry(en.key, { startTime: e.target.value })} />
                        </div>
                        <div className="col-span-1 sm:col-span-3">
                          <label className="label !mb-1">End time</label>
                          <input type="time" className={detailInputCls} value={en.endTime} onChange={(e) => updateEntry(en.key, { endTime: e.target.value })} />
                        </div>
                        <div className="col-span-2 sm:col-span-6 flex items-center justify-end text-xs text-slate-300">
                          {en.existingId ? (
                            <span>Saved class · keeps its original record when updated</span>
                          ) : (
                            <span>New class · added on save</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {step === 'review' && reviewData?.plan && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-500 bg-[#253244] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-bold text-white">Review routine changes for {selectedTeacher?.name}</h4>
                <span className="badge bg-slate-700 text-slate-100">{version}</span>
              </div>
              <p className="mt-1 text-xs text-slate-300">Nothing has been saved yet. Check the exact changes below, then confirm.</p>

              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-emerald-700/60 bg-emerald-950/40 px-3 py-2.5 text-center">
                  <p className="text-2xl font-bold text-emerald-200">+{reviewData.plan.stats.createCount}</p>
                  <p className="text-xs font-semibold text-emerald-100">New slots</p>
                </div>
                <div className="rounded-lg border border-blue-700/60 bg-blue-950/40 px-3 py-2.5 text-center">
                  <p className="text-2xl font-bold text-blue-200">{reviewData.plan.stats.updateCount}</p>
                  <p className="text-xs font-semibold text-blue-100">Updated (ID kept)</p>
                </div>
                <div className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2.5 text-center">
                  <p className="text-2xl font-bold text-red-200">−{reviewData.plan.stats.deleteCount}</p>
                  <p className="text-xs font-semibold text-red-100">Removed slots</p>
                </div>
                <div className="rounded-lg border border-slate-500/70 bg-slate-800/60 px-3 py-2.5 text-center">
                  <p className="text-2xl font-bold text-slate-100">{reviewData.plan.stats.unchangedCount}</p>
                  <p className="text-xs font-semibold text-slate-300">Unchanged</p>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-700/50 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-100 space-y-1">
              <div className="flex items-center gap-2 font-semibold text-sm text-emerald-200"><ShieldCheck className="h-4 w-4" /> What is protected</div>
              <p>• Already-saved proxy assignments and totals (Dashboard, Summary, History) are <strong>not changed</strong>. Future proxy plans use this updated routine.</p>
              <p>• Updated classes keep their original records; only classes listed under “Removed” are deleted.</p>
              <p>• Only {selectedTeacher?.name || 'this teacher'}'s routine is updated — other teachers are untouched.</p>
            </div>

            {!reviewData.plan.ok && (
              <div className="alert-error">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">These changes can no longer be applied cleanly:</p>
                  <ul className="mt-1 list-disc pl-5 text-xs">{reviewData.plan.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                  <p className="mt-1">Click “Back to edit” and try again.</p>
                </div>
              </div>
            )}

            {reviewData.plan.impact.removedAssignmentRefs + reviewData.plan.impact.updatedAssignmentRefs > 0 && (
              <div className="rounded-lg border border-amber-600/70 bg-amber-950/50 px-4 py-3 text-xs text-amber-100 space-y-1">
                <div className="flex items-center gap-2 font-semibold text-sm text-amber-200"><Info className="h-4 w-4" /> Saved assignments referencing these slots</div>
                <p>
                  {reviewData.plan.impact.removedAssignmentRefs + reviewData.plan.impact.updatedAssignmentRefs} non-cancelled assignment(s) reference slots being changed
                  ({reviewData.plan.impact.removedAssignmentRefs} removed, {reviewData.plan.impact.updatedAssignmentRefs} updated).
                </p>
                {reviewData.plan.impact.futureAssignmentRefs > 0 && (
                  <p>{reviewData.plan.impact.futureAssignmentRefs} of those are on or after today ({todayISO}).</p>
                )}
                <p>Those saved assignment records keep their stored class, time, and proxy counts — their history is not rewritten.</p>
              </div>
            )}

            {reviewData.plan.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-600/80 bg-amber-950/60 px-4 py-3 text-xs text-amber-100 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-sm text-amber-200"><AlertTriangle className="h-4 w-4" /> Overlapping class times for this teacher ({reviewData.plan.warnings.length})</div>
                <ul className="max-h-32 space-y-1 overflow-y-auto list-disc pl-5">
                  {reviewData.plan.warnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
                <label className="flex items-center gap-2 pt-1 font-semibold text-amber-100 cursor-pointer">
                  <input type="checkbox" className="h-4 w-4 accent-amber-500" checked={confirmWarnings} onChange={(e) => setConfirmWarnings(e.target.checked)} />
                  I understand these overlapping times and want to save anyway
                </label>
              </div>
            )}

            {reviewData.plan.stats.createCount + reviewData.plan.stats.updateCount + reviewData.plan.stats.deleteCount === 0 && (
              <div className="rounded-lg border border-slate-500 bg-slate-800/60 px-4 py-3 text-sm text-slate-200">
                No routine slots differ from the saved version. Click “Back to edit” to make changes.
              </div>
            )}

            {reviewData.plan.deletes.length > 0 && (
              <div className="rounded-lg border border-red-700/70 bg-red-950/40 px-4 py-3">
                <p className="text-sm font-bold text-red-200">Slots to be removed ({reviewData.plan.deletes.length})</p>
                <p className="text-xs text-red-200/80">Includes cells you cleared or removed. Existing assignments are not deleted.</p>
                <div className="mt-1.5 max-h-40 overflow-y-auto">
                  {renderList(reviewData.plan.deletes.map((id) => {
                    const s = reviewData.beforeById.get(id);
                    return s
                      ? <span>{s.day} · {s.periodLabel} · <strong>{s.className}</strong> ({s.subject}, {s.startTime}–{s.endTime})</span>
                      : id;
                  }), 50)}
                </div>
              </div>
            )}

            {reviewData.plan.updates.length > 0 && (
              <div className="rounded-lg border border-blue-700/60 bg-blue-950/30 px-4 py-3">
                <p className="text-sm font-bold text-blue-200">Slots to be updated ({reviewData.plan.updates.length})</p>
                <div className="mt-1.5 max-h-40 overflow-y-auto">
                  {renderList(reviewData.plan.updates.map((u) => {
                    const before = reviewData.beforeById.get(u.id) || u;
                    return <span>{u.day} · {u.periodLabel} · {describeChange(before, u)}</span>;
                  }), 50)}
                </div>
              </div>
            )}

            {reviewData.plan.creates.length > 0 && (
              <div className="rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-4 py-3">
                <p className="text-sm font-bold text-emerald-200">New slots to be added ({reviewData.plan.creates.length})</p>
                <div className="mt-1.5 max-h-40 overflow-y-auto">
                  {renderList(reviewData.plan.creates.map((c) => (
                    <span>{c.day} · {c.periodLabel} · <strong>{c.className}</strong> · {c.subject} · {c.startTime}–{c.endTime} ({c.version})</span>
                  )), 50)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
