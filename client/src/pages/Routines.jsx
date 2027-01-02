import React, { useEffect, useMemo, useState } from 'react';
import {
  Search, Plus, RefreshCw, X, AlertCircle, CheckCircle2, ArrowUp, ArrowDown,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { groupRoutineBlocks } from '../services/domain.js';
import timeMap from '../data/timeMap.json';
import { EmptyState } from '../components/common.jsx';
import RoutineBlockCard from '../components/RoutineBlockCard.jsx';
import RoutineEditorModal from '../components/RoutineEditorModal.jsx';
import { VERSION_SCHOOL_NAMES, compareBlocksByEmpId } from '../utils/routineUi.js';
import { useAuth } from '../auth/AuthContext.jsx';

const GRID_CLASSES = {
  1: 'grid grid-cols-1 gap-4',
  2: 'grid grid-cols-1 gap-4 lg:grid-cols-2',
  3: 'grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3',
};

export default function Routines() {
  const { canEdit } = useAuth();
  const [routines, setRoutines] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [versionTab, setVersionTab] = useState('ALL'); // 'ALL' | 'NDMSC' | 'JIDSC' | other
  const [columns, setColumns] = useState(2);
  const [matrixSort, setMatrixSort] = useState({ by: 'empId', dir: 'asc' });
  const [search, setSearch] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('ALL');
  const [editor, setEditor] = useState(null); // { key, init }

  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [r, t] = await Promise.all([api.routines.list(), api.teachers.list()]);
      setRoutines(r);
      setTeachers(t);
    } catch (e) {
      setError(e.message || 'Failed to load routines');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const sortedTeachers = useMemo(
    () => [...teachers].sort((a, b) => {
      const ea = String(a.empId || '');
      const eb = String(b.empId || '');
      if (ea && eb && ea !== eb) return Number(ea) - Number(eb) || ea.localeCompare(eb);
      if (ea && !eb) return -1;
      if (!ea && eb) return 1;
      return a.name.localeCompare(b.name);
    }),
    [teachers]
  );

  const allBlocks = useMemo(
    () => groupRoutineBlocks({ routines, teachers, timeMap }),
    [routines, teachers, timeMap]
  );

  const versionTabs = useMemo(() => {
    const counts = new Map();
    for (const b of allBlocks) counts.set(b.version, (counts.get(b.version) || 0) + 1);
    const keys = [...counts.keys()].sort((a, b) => {
      const order = (v) => (v === 'NDMSC' ? 0 : v === 'JIDSC' ? 1 : 2);
      return order(a) - order(b) || a.localeCompare(b);
    });
    return { keys, total: allBlocks.length, counts };
  }, [allBlocks]);

  const filteredBlocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = allBlocks.filter((b) => {
      if (versionTab !== 'ALL' && b.version !== versionTab) return false;
      if (teacherFilter !== 'ALL' && b.teacherId !== teacherFilter) return false;
      if (q) {
        const headHay = `${b.teacherName} ${b.empId || ''} ${b.subject || ''} ${b.subjects.join(' ')} ${b.version}`.toLowerCase();
        const cellHit = b.slots.some((s) => `${s.className} ${s.section || ''} ${s.room || ''} ${s.subject}`.toLowerCase().includes(q));
        if (!headHay.includes(q) && !cellHit) return false;
      }
      return true;
    });

    const cmp = (a, b) => {
      if (matrixSort.by === 'name') {
        return a.teacherName.localeCompare(b.teacherName) || compareBlocksByEmpId(a, b);
      }
      if (matrixSort.by === 'subject') {
        return a.subject.localeCompare(b.subject) || compareBlocksByEmpId(a, b);
      }
      return compareBlocksByEmpId(a, b);
    };
    return [...base].sort((a, b) => (matrixSort.dir === 'desc' ? -cmp(a, b) : cmp(a, b)));
  }, [allBlocks, versionTab, teacherFilter, search, matrixSort]);

  const blocksByVersion = useMemo(() => {
    const map = new Map();
    for (const b of filteredBlocks) {
      if (!map.has(b.version)) map.set(b.version, []);
      map.get(b.version).push(b);
    }
    return [...map.entries()].sort(([va], [vb]) => {
      const order = (v) => (v === 'NDMSC' ? 0 : v === 'JIDSC' ? 1 : 2);
      return order(va) - order(vb) || va.localeCompare(vb);
    });
  }, [filteredBlocks]);

  const selectedTeacherObj = teacherFilter !== 'ALL' ? teacherMap.get(teacherFilter) : null;

  const openBlockEditor = (block, focusCell = null) => {
    if (!canEdit) return;
    setEditor({
      key: `edit_${block.key}_${Date.now()}`,
      init: {
        mode: 'edit',
        teacherId: block.teacherId,
        version: block.version,
        shift: block.shift,
        subject: block.subject,
        originalSlots: block.slots,
        focusCell,
      },
    });
  };

  const openCreateBlock = (prefill = {}) => {
    if (!canEdit) return;
    const fallbackTeacher = sortedTeachers.find((t) => t.active) || sortedTeachers[0];
    const tid = prefill.teacherId
      || (teacherFilter !== 'ALL' ? teacherFilter : '')
      || fallbackTeacher?.id
      || '';
    const t = teacherMap.get(tid) || fallbackTeacher;
    const version = prefill.version
      || (versionTab === 'NDMSC' || versionTab === 'JIDSC' ? versionTab : 'NDMSC');
    const subject = prefill.subject || t?.subjects?.[0] || '';
    setEditor({
      key: `create_${tid}_${version}_${Date.now()}`,
      init: {
        mode: 'create',
        teacherId: t?.id || tid,
        version,
        shift: 'U',
        subject,
        originalSlots: [],
        focusCell: null,
      },
    });
  };

  const handleBlockSaved = async (result, meta) => {
    setEditor(null);
    setNotice(`Routine saved for ${meta.teacherName || 'teacher'}: ${result.created} added, ${result.updated} updated, ${result.deleted} removed. Future proxy plans will use the updated routine.`);
    await load({ silent: true });
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="alert-error justify-between">
          <div className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>
          <button type="button" className="text-red-700 hover:text-slate-900" onClick={() => setError('')}><X className="h-4 w-4" /></button>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" /><span>{notice}</span></div>
          <button type="button" className="text-emerald-800 hover:text-slate-900" onClick={() => setNotice('')} aria-label="Dismiss"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Class routines</h2>
            <p className="muted mt-1 text-xs">
              {canEdit
                ? <>Weekly routines (Sunday – Thursday, periods 1–7). Click <strong>Edit routine</strong> or any cell to update a teacher’s schedule.</>
                : 'Weekly routines (Sunday – Thursday, periods 1–7). Read-only view — search, sort, and filter to browse schedules.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => load()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            {canEdit && (
              <button type="button" className="btn-primary" onClick={() => openCreateBlock()} disabled={!teachers.length}>
                <Plus className="h-4 w-4" /> Add routine
              </button>
            )}
          </div>
        </div>

        {/* School tabs + column switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 pt-3">
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setVersionTab('ALL')}
              className={`rounded-t-lg border-b-2 px-4 py-2.5 text-xs font-bold transition-colors ${versionTab === 'ALL' ? 'border-blue-500 bg-slate-50 text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
            >
              All schools <span className="ml-1 font-medium text-slate-500">({versionTabs.total})</span>
            </button>
            {versionTabs.keys.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVersionTab(v)}
                className={`rounded-t-lg border-b-2 px-4 py-2.5 text-xs font-bold transition-colors ${versionTab === v ? 'border-blue-500 bg-slate-50 text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 pb-2">
            <span className="text-xs font-semibold text-slate-600">Columns</span>
            <div className="inline-flex rounded-lg border border-slate-300 bg-[#efe6d8] p-0.5">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setColumns(n)}
                  className={`h-7 w-8 rounded-md text-xs font-bold transition-colors ${columns === n ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                  aria-pressed={columns === n}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 px-5 py-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input className="input !pl-9" placeholder="Search teacher, Emp ID, subject, class…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="input lg:col-span-4" value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)} aria-label="Filter by teacher">
            <option value="ALL">All teachers</option>
            {sortedTeachers.map((t) => <option key={t.id} value={t.id}>{t.empId ? `${t.empId} · ` : ''}{t.name}{!t.active ? ' (inactive)' : ''}</option>)}
          </select>
          <div className="flex gap-2 lg:col-span-4">
            <select
              className="input"
              value={matrixSort.by}
              onChange={(e) => setMatrixSort((s) => ({ ...s, by: e.target.value }))}
              aria-label="Sort routines by"
            >
              <option value="empId">Sort by Emp ID</option>
              <option value="name">Sort by Teacher name</option>
              <option value="subject">Sort by Subject</option>
            </select>
            <button
              type="button"
              className="btn-secondary !px-3"
              onClick={() => setMatrixSort((s) => ({ ...s, dir: s.dir === 'asc' ? 'desc' : 'asc' }))}
              title={matrixSort.dir === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending'}
              aria-label="Toggle sort direction"
            >
              {matrixSort.dir === 'asc' ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Excel sheet layout */}
        <div className="space-y-8 p-5">
          {loading ? (
            <div className="py-14 text-center text-sm font-medium text-slate-600">Loading routines…</div>
          ) : filteredBlocks.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50">
              <EmptyState
                title={selectedTeacherObj ? `No routine found for ${selectedTeacherObj.name} in this view` : 'No routines found'}
                description={selectedTeacherObj
                  ? 'You can create a weekly routine for this teacher now.'
                  : 'Try adjusting your search or school tab.'}
                action={selectedTeacherObj && canEdit ? (
                  <button type="button" className="btn-primary" onClick={() => openCreateBlock({ teacherId: selectedTeacherObj.id })}>
                    <Plus className="h-4 w-4" /> Add routine for {selectedTeacherObj.name}
                  </button>
                ) : null}
              />
            </div>
          ) : (
            blocksByVersion.map(([version, blocks]) => {
              const slotTotal = blocks.reduce((sum, b) => sum + b.count, 0);
              const teacherCount = new Set(blocks.map((b) => b.teacherId)).size;
              const schoolName = VERSION_SCHOOL_NAMES[version] || `${version} Routine`;
              return (
                <section key={version} className="space-y-4" aria-label={`${schoolName} routine sheet`}>
                  <div className="overflow-hidden rounded-lg border border-slate-300 bg-slate-50 shadow-sm">
                    <div className="border-b border-slate-200 bg-slate-100 px-4 py-3 text-center">
                      <h3 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">{schoolName}</h3>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-slate-600">
                      <span>{version} · Sunday – Thursday · Periods 1 – 7</span>
                      <span className="font-semibold text-slate-700">{teacherCount} teacher{teacherCount === 1 ? '' : 's'} · {slotTotal} class{slotTotal === 1 ? '' : 'es'}</span>
                    </div>
                  </div>

                  <div className={GRID_CLASSES[columns] || GRID_CLASSES[2]}>
                    {blocks.map((b) => (
                      <RoutineBlockCard
                        key={b.key}
                        block={b}
                        highlightQuery={search}
                        onEdit={canEdit ? (blk) => openBlockEditor(blk) : undefined}
                        onCellClick={canEdit ? (blk, day, period) => openBlockEditor(blk, { day, period }) : undefined}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </div>
      </div>

      {canEdit && editor && (
        <RoutineEditorModal
          key={editor.key}
          init={editor.init}
          teachers={sortedTeachers}
          routines={routines}
          allBlocks={allBlocks}
          onClose={() => setEditor(null)}
          onSaved={handleBlockSaved}
          onSwitchToBlock={(blk) => openBlockEditor(blk)}
        />
      )}
    </div>
  );
}
