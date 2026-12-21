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
      setSaved(a); setRows(a); setTeachers(t); setAbsences(ab);
      setWorkloads(new Map((dash.busiest || []).map((b) => [b.teacherId, b.total])));
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, [date]);

  const absentIds = useMemo(() => new Set(absences.map((a) => a.teacherId)), [absences]);

  const generate = async () => {
    setBusy(true); setErr(''); setNotice('');
    try {
      const plan = await api.assignments.generate(date, [...absentIds]);
      setRows(plan.assignments);
      setSummary(plan.summary);
      setNotice(plan.summary.affectedClassCount === 0
        ? 'No classes found for absent teachers on this date (check the day/routine).'
        : `Plan generated: ${plan.summary.assignedCount} assigned, ${plan.summary.unassignedCount} unassigned.`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const saveAll = async () => {
    if (!rows.length) return setErr('Nothing to save. Generate a plan first.');
    const unsaved = rows.filter((r) => String(r.id).startsWith('plan_'));
    if (!unsaved.length) return setNotice('All rows are already saved.');
    setBusy(true); setErr(''); setNotice('');
    try {
      const res = await api.assignments.save(date, unsaved);
      setNotice(`Saved ${res.savedCount} assignment(s).`);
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
    } catch (e) { setErr(e.data?.error || e.message); }
    finally { setBusy(false); }
  };

  const proxyOptions = teachers.filter((t) => t.active && !absentIds.has(t.id));

  return (
    <div className="space-y-5">
      <div className="card p-5 flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
        <div>
          <div className="text-sm font-medium text-slate-900">Proxy plan for {date}</div>
          <div className="text-xs text-slate-500">
            {absentIds.size} absent teacher(s) · {saved.length} saved assignment(s)
          </div>
          {summary && <div className="text-xs text-slate-500 mt-1">
            Last generation: {summary.affectedClassCount} classes · {summary.assignedCount} assigned · {summary.unassignedCount} unassigned
          </div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={generate} disabled={busy || absentIds.size === 0}><Sparkles size={16} /> Generate for all absences</button>
          <button className="btn-secondary" onClick={saveAll} disabled={busy || !rows.some((r) => String(r.id).startsWith('plan_'))}><Save size={16} /> Save all</button>
          <button className="btn-secondary" onClick={load}><RefreshCw size={16} /> Reload</button>
        </div>
      </div>

      {err && <div className="rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm flex gap-2"><AlertCircle size={16} className="shrink-0 mt-0.5" />{err}</div>}
      {notice && <div className="rounded-lg bg-emerald-50 text-emerald-700 px-4 py-3 text-sm">{notice}</div>}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px]">
            <thead><tr>
              <th className="table-th">Absent teacher</th><th className="table-th">Class</th><th className="table-th">Subject</th>
              <th className="table-th">Period & time</th><th className="table-th">Assigned proxy</th><th className="table-th">Proxy workload</th>
              <th className="table-th">Status</th><th className="table-th text-right">Actions</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="table-td font-medium text-slate-900">{r.absentTeacherName}</td>
                  <td className="table-td">{r.className}{r.section ? ` (${r.section})` : ''}<div className="text-[10px] text-slate-400">{r.version}</div></td>
                  <td className="table-td">{r.subject}</td>
                  <td className="table-td"><div className="text-xs text-slate-600">{r.periodLabel || '—'}</div><div className="font-mono text-xs text-slate-500">{r.startTime}–{r.endTime}</div></td>
                  <td className="table-td">
                    {r.proxyTeacherName ? <span className="font-medium text-slate-900">{r.proxyTeacherName}</span> : <span className="text-slate-400">—</span>}
                    {r.note && <div className="text-[10px] text-amber-600 mt-0.5">{r.note}</div>}
                  </td>
                  <td className="table-td">{r.proxyTeacherId ? (workloads.get(r.proxyTeacherId) ?? '—') : '—'}</td>
                  <td className="table-td"><StatusBadge status={r.status} /></td>
                  <td className="table-td">
                    <div className="flex justify-end gap-1">
                      <button className="p-2 rounded-md hover:bg-blue-50 text-blue-600" title="Approve" onClick={() => approve(r)}><CheckCircle2 size={15} /></button>
                      <button className="p-2 rounded-md hover:bg-slate-100" title="Edit override" onClick={() => openEdit(r)}><Pencil size={15} /></button>
                      <button className="p-2 rounded-md hover:bg-slate-100" title="Regenerate" onClick={() => regenerateRow(r)}><RefreshCw size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan="8" className="table-td text-center text-slate-500 py-10">
                No assignments yet. Mark absences, then click <strong>Generate for all absences</strong>.
              </td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!editing} title="Manual override" onClose={() => setEditing(null)}>
        <form onSubmit={saveEdit} className="space-y-4">
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <div><strong>{editing?.absentTeacherName}</strong> → {editing?.className} · {editing?.subject}</div>
            <div className="text-xs text-slate-500 mt-1">{editing?.startTime}–{editing?.endTime} ({editing?.periodLabel})</div>
          </div>
          <div>
            <label className="label">Replacement teacher</label>
            <select className="input" value={editProxy} onChange={(e) => setEditProxy(e.target.value)}>
              <option value="">— Unassigned —</option>
              {proxyOptions.map((t) => <option key={t.id} value={t.id}>{t.name} · {(t.subjects || []).join(', ')}</option>)}
            </select>
            <p className="text-xs text-slate-500 mt-2">The app validates absence, daily limit and real-time conflicts on save.</p>
          </div>
          {err && <div className="rounded-lg bg-red-50 text-red-700 px-3 py-2 text-sm">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Apply override'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
