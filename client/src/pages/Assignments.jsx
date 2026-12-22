import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, CheckCircle2, Pencil, AlertCircle, Sparkles } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import Modal from '../components/Modal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

export default function Assignments({ date }) {
  const [rows, setRows] = useState([]);       // working rows (plan or saved)
  const [saved, setSaved] = useState([]);     // persisted rows
  const [teachers, setTeachers] = useState([]);
  const [absences, setAbsences] = useState([]);
  const [workloads, setWorkloads] = useState(new Map());
  const [summary, setSummary] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editProxy, setEditProxy] = useState('');
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setErr('');
    try {
      const [a, t, ab, dash] = await Promise.all([
        api.assignments.list({ date }),
        api.teachers.list(),
        api.absences.list({ date }),
        api.dashboard.daily(date),
      ]);
      const active = a.filter((x) => x.status !== 'CANCELLED');
      setSaved(active); setRows(active); setTeachers(t); setAbsences(ab);
      setWorkloads(new Map((dash.busiest || []).map((b) => [b.teacherId, b.total])));
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, [date]);

  const absentIds = useMemo(() => new Set(absences.map((a) => a.teacherId)), [absences]);

  // Keep every absent teacher's proxies together, then order each group by time.
  const groupedRows = useMemo(() => {
    const ordered = [...rows].sort((a, b) =>
      String(a.absentTeacherName || '').localeCompare(String(b.absentTeacherName || '')) ||
      String(a.startTime || '').localeCompare(String(b.startTime || '')) ||
      String(a.className || '').localeCompare(String(b.className || ''))
    );
    const counts = new Map();
    for (const r of ordered) {
      const key = r.absentTeacherId || r.absentTeacherName;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let previous = null;
    return ordered.map((r) => {
      const key = r.absentTeacherId || r.absentTeacherName;
      const groupStart = key !== previous;
      previous = key;
      return { ...r, groupStart, groupSize: counts.get(key) || 1 };
    });
  }, [rows]);

  const generate = async () => {
    setBusy(true); setErr(''); setNotice('');
    try {
      const plan = await api.assignments.generate(date, [...absentIds]);
      setRows(plan.assignments);
      setSummary(plan.summary);
      const dup = plan.summary.skippedDuplicateClassCount || 0;
      setNotice(plan.summary.affectedClassCount === 0
        ? 'No classes found for absent teachers on this date (check the day/routine).'
        : `Plan generated: ${plan.summary.assignedCount} assigned, ${plan.summary.unassignedCount} unassigned${dup ? ` · ${dup} duplicate class slot(s) skipped` : ''}.`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const saveAll = async () => {
    if (!rows.length) return setErr('Nothing to save. Generate a plan first.');
    const unsaved = rows.filter((r) => String(r.id).startsWith('plan_'));
    if (!unsaved.length) return setNotice('All rows are already saved.');
    setBusy(true); setErr(''); setNotice('');
    try {
      const res = await api.assignments.save(date, unsaved);
      setNotice(`Saved ${res.length} assignment(s).`);
      await load();
    } catch (e) {
      setErr(e.errors?.length
        ? `${e.message}: ${e.errors.map((x) => `${x.routineSlotId} (${(x.reasons || [x.error]).join(', ')})`).join('; ')}`
        : e.message);
    } finally { setBusy(false); }
  };

  const approve = async (row) => {
    setErr(''); setNotice('');
    try {
      if (String(row.id).startsWith('plan_')) {
        setRows((prev) => prev.map((r) => r.id === row.id ? { ...r, status: 'APPROVED' } : r));
        setNotice('Approval staged — click Save all to persist.');
      } else {
        const updated = await api.assignments.update(row.id, { status: 'APPROVED' });
        setRows((prev) => prev.map((r) => r.id === row.id ? updated : r));
        setSaved((prev) => prev.map((r) => r.id === row.id ? updated : r));
        setNotice('Assignment approved.');
      }
    } catch (e) { setErr(e.message); }
  };

  const regenerateRow = async (row) => {
    setBusy(true); setErr(''); setNotice('');
    try {
      if (String(row.id).startsWith('plan_')) {
        await generate();
      } else {
        const updated = await api.assignments.regenerate(row.id);
        setRows((prev) => prev.map((r) => r.id === row.id ? updated : r));
        setSaved((prev) => prev.map((r) => r.id === row.id ? updated : r));
        setNotice('Suggestion regenerated with the shared validation rules.');
      }
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const openEdit = (row) => { setEditing(row); setEditProxy(row.proxyTeacherId || ''); setErr(''); };
  const saveEdit = async (e) => {
    e.preventDefault(); setErr(''); setNotice(''); setBusy(true);
    try {
      const proxyId = editProxy || null;
      if (String(editing.id).startsWith('plan_')) {
        setRows((prev) => prev.map((r) => r.id === editing.id ? {
          ...r,
          proxyTeacherId: proxyId,
          proxyTeacherName: teachers.find((t) => t.id === proxyId)?.name || null,
          status: proxyId ? 'ASSIGNED' : 'UNASSIGNED',
        } : r));
        setNotice('Override staged — rules will be checked on Save all.');
      } else {
        const updated = await api.assignments.update(editing.id, { proxyTeacherId: proxyId });
        setRows((prev) => prev.map((r) => r.id === editing.id ? updated : r));
        setSaved((prev) => prev.map((r) => r.id === editing.id ? updated : r));
        setNotice('Override saved after rule validation.');
      }
      setEditing(null);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const proxyOptions = teachers.filter((t) => t.active && !absentIds.has(t.id));

  return (
    <div className="space-y-6">
      <section className="card p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="text-lg font-semibold text-slate-100">Proxy plan for {date}</div>
            <div className="muted mt-1">
              {absentIds.size} absent teacher(s) · {saved.length} saved assignment(s)
            </div>
            {summary && <div className="muted mt-1">
              Last generation: {summary.affectedClassCount} classes · {summary.assignedCount} assigned · {summary.unassignedCount} unassigned
            </div>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={generate} disabled={busy || absentIds.size === 0}><Sparkles size={17} /> Generate for all absences</button>
            <button className="btn-secondary" onClick={saveAll} disabled={busy || !rows.some((r) => String(r.id).startsWith('plan_'))}><Save size={17} /> Save all</button>
            <button className="btn-secondary" onClick={load}><RefreshCw size={17} /> Reload</button>
          </div>
        </div>
      </section>

      {err && <div className="alert-error"><AlertCircle size={18} className="shrink-0" />{err}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      <div className="card overflow-hidden">
        <div className="card-header">
          <div>
            <h2 className="section-title">Assignment review</h2>
            <p className="muted mt-1">Approve, override or regenerate any suggestion</p>
          </div>
          <span className="pill">{rows.length} row{rows.length === 1 ? '' : 's'}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table min-w-[1100px]">
            <thead><tr>
              <th className="table-th">Absent teacher</th><th className="table-th">Class</th><th className="table-th">Subject</th>
              <th className="table-th">Period & time</th><th className="table-th">Assigned proxy</th><th className="table-th">Proxy workload</th>
              <th className="table-th">Status</th><th className="table-th text-right">Actions</th>
            </tr></thead>
            <tbody>
              {groupedRows.map((r) => (
                <React.Fragment key={r.id}>
                {r.groupStart && (
                  <tr className="bg-white/[0.04]">
                    <td colSpan={8} className="border-b border-white/10 px-5 py-3">
                      <span className="inline-flex items-center gap-2 text-base font-semibold text-slate-300">
                        <span className="h-2 w-2 rounded-full bg-brand-500" />
                        {r.absentTeacherName}
                        <span className="text-sm font-medium text-slate-400">· {r.groupSize} class{r.groupSize === 1 ? '' : 'es'}</span>
                      </span>
                    </td>
                  </tr>
                )}
                <tr className="hover:bg-brand-50/70">
                  <td className="table-td font-medium text-slate-100">
                    {r.groupStart ? r.absentTeacherName : <span className="pl-6 text-slate-400">↳</span>}
                  </td>
                  <td className="table-td">{r.className}{r.section ? ` (${r.section})` : ''}<div className="text-sm text-slate-400">{r.version}</div></td>
                  <td className="table-td">{r.subject}</td>
                  <td className="table-td"><div className="text-sm text-slate-400">{r.periodLabel || '—'}</div><div className="font-mono text-sm text-slate-400">{r.startTime}–{r.endTime}</div></td>
                  <td className="table-td">
                    {r.proxyTeacherName ? <span className="font-medium text-slate-100">{r.proxyTeacherName}</span> : <span className="text-slate-400">—</span>}
                    {r.note && <div className="mt-1 text-sm text-amber-400">{r.note}</div>}
                  </td>
                  <td className="table-td">{r.proxyTeacherId ? (workloads.get(r.proxyTeacherId) ?? '—') : '—'}</td>
                  <td className="table-td"><StatusBadge status={r.status} /></td>
                  <td className="table-td">
                    <div className="flex justify-end gap-1">
                      <button className="icon-btn hover:border-brand-400/30 hover:bg-brand-500/10 hover:text-brand-300" title="Approve" onClick={() => approve(r)}><CheckCircle2 size={17} /></button>
                      <button className="icon-btn" title="Edit override" onClick={() => openEdit(r)}><Pencil size={17} /></button>
                      <button className="icon-btn" title="Regenerate" onClick={() => regenerateRow(r)}><RefreshCw size={17} /></button>
                    </div>
                  </td>
                </tr>
                </React.Fragment>
              ))}
              {rows.length === 0 && <tr><td colSpan="8" className="table-td text-center text-slate-400 py-10">
                No assignments yet. Mark absences, then click <strong>Generate for all absences</strong>.
              </td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!editing} title="Manual override" onClose={() => setEditing(null)}>
        <form onSubmit={saveEdit} className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-base">
            <div><strong>{editing?.absentTeacherName}</strong> → {editing?.className} · {editing?.subject}</div>
            <div className="muted mt-1">{editing?.startTime}–{editing?.endTime} ({editing?.periodLabel})</div>
          </div>
          <div>
            <label className="label">Replacement teacher</label>
            <select className="input" value={editProxy} onChange={(e) => setEditProxy(e.target.value)}>
              <option value="">— Unassigned —</option>
              {proxyOptions.map((t) => <option key={t.id} value={t.id}>{t.name} · {(t.subjects || []).join(', ')}</option>)}
            </select>
            <p className="muted mt-2">The app validates absence, daily limit and real-time conflicts on save.</p>
          </div>
          {err && <div className="alert-error">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Apply override'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
