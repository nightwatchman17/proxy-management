import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Filter } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import Modal from '../components/Modal.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const empty = { teacherId: '', day: 'Sunday', version: 'JIDSC', className: '', subject: '', periodLabel: '', startTime: '08:00', endTime: '08:45', room: '' };

export default function Routines() {
  const [slots, setSlots] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [filters, setFilters] = useState({ day: '', version: '' });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState('');

  const load = () => Promise.all([
    api.routines.list(filters),
    api.teachers.list(),
  ]).then(([r, t]) => { setSlots(r); setTeachers(t); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [filters.day, filters.version]);

  const tmap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const openNew = () => { setEditing(null); setForm(empty); setErr(''); setOpen(true); };
  const openEdit = (r) => {
    setEditing(r.id);
    setForm({
      teacherId: r.teacherId, day: r.day, version: r.version, className: r.className,
      subject: r.subject, periodLabel: r.periodLabel || '', startTime: r.startTime,
      endTime: r.endTime, room: r.room || '',
    });
    setErr(''); setOpen(true);
  };

  const save = async (e) => {
    e.preventDefault(); setErr('');
    if (!form.teacherId || !form.className || !form.subject || !form.startTime || !form.endTime) {
      return setErr('Teacher, class, subject and time are required');
    }
    if (form.startTime >= form.endTime) return setErr('Start time must be before end time');
    try {
      if (editing) await api.routines.update(editing, form);
      else await api.routines.create(form);
      setOpen(false); setEditing(null); setForm(empty); await load();
    } catch (e) { setErr(e.message); }
  };

  const remove = async (id) => {
    if (!window.confirm('Delete this routine slot?')) return;
    await api.routines.remove(id); await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex items-center gap-2">
          <Filter size={16} className="text-slate-400" />
          <select className="input w-auto" value={filters.day} onChange={(e) => setFilters({ ...filters, day: e.target.value })}>
            <option value="">All days</option>{DAYS.map((d) => <option key={d}>{d}</option>)}
          </select>
          <select className="input w-auto" value={filters.version} onChange={(e) => setFilters({ ...filters, version: e.target.value })}>
            <option value="">All versions</option><option>JIDSC</option><option>NDMSC</option>
          </select>
          <span className="pill">{slots.length} slots</span>
        </div>
        <button className="btn-primary" onClick={openNew}><Plus size={17} /> Add slot</button>
      </div>
      {err && <div className="alert-error">{err}</div>}

      <div className="card overflow-hidden">
        <div className="card-header">
          <div>
            <h2 className="section-title">Routine slots</h2>
            <p className="muted mt-1">Actual start and end times drive conflict checks</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead><tr>
              <th className="table-th">Day</th><th className="table-th">Version</th><th className="table-th">Teacher</th><th className="table-th">Class</th><th className="table-th">Subject</th><th className="table-th">Period</th><th className="table-th">Actual time</th><th className="table-th text-right">Action</th>
            </tr></thead>
            <tbody>
              {slots.map((r) => (
                <tr key={r.id} className="hover:bg-white/5">
                  <td className="table-td text-slate-400">{r.day}</td>
                  <td className="table-td"><span className={`badge ${r.version === 'JIDSC' ? 'bg-sky-500/15 text-sky-300 ring-1 ring-inset ring-sky-400/20' : 'bg-violet-500/15 text-violet-300 ring-1 ring-inset ring-violet-400/20'}`}>{r.version}</span></td>
                  <td className="table-td font-medium">{tmap.get(r.teacherId)?.name || r.teacherName || r.teacherId}</td>
                  <td className="table-td">{r.className}</td>
                  <td className="table-td">{r.subject}</td>
                  <td className="table-td text-slate-400">{r.periodLabel || '—'}</td>
                  <td className="table-td font-mono text-sm">{r.startTime}–{r.endTime}</td>
                  <td className="table-td">
                    <div className="flex justify-end gap-1">
                      <button className="icon-btn" title="Edit" onClick={() => openEdit(r)}><Pencil size={17} /></button>
                      <button className="icon-btn hover:border-red-400/30 hover:bg-red-500/10 hover:text-red-400" title="Delete" onClick={() => remove(r.id)}><Trash2 size={17} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {slots.length === 0 && <tr><td colSpan="8" className="table-td text-center text-slate-400 py-8">No routine slots match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} title={editing ? 'Edit routine slot' : 'Add routine slot'} onClose={() => setOpen(false)} width="max-w-2xl">
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Teacher</label>
              <select className="input" value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
                <option value="">Select teacher</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div><label className="label">Day</label>
              <select className="input" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
            </div>
            <div><label className="label">Version</label>
              <select className="input" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })}><option>JIDSC</option><option>NDMSC</option></select>
            </div>
            <div><label className="label">Class</label><input className="input" value={form.className} onChange={(e) => setForm({ ...form, className: e.target.value })} /></div>
            <div><label className="label">Subject</label><input className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></div>
            <div><label className="label">Period label</label><input className="input" value={form.periodLabel} onChange={(e) => setForm({ ...form, periodLabel: e.target.value })} placeholder="Period 1" /></div>
            <div><label className="label">Start time</label><input type="time" className="input" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></div>
            <div><label className="label">End time</label><input type="time" className="input" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></div>
          </div>
          {err && <div className="alert-error">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary">{editing ? 'Save changes' : 'Add slot'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
