import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Search, UserCheck, UserX, Trash2 } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import Modal from '../components/Modal.jsx';

const empty = { name: '', subjects: '', email: '', phone: '', active: true };

export default function Teachers() {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.teachers.list().then(setItems).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((t) =>
      t.name.toLowerCase().includes(q) || (t.subjects || []).some((s) => s.toLowerCase().includes(q))
    );
  }, [items, search]);

  const openNew = () => { setEditing('new'); setForm(empty); setErr(''); };
  const openEdit = (t) => {
    setEditing(t.id);
    setForm({ name: t.name, subjects: (t.subjects || []).join(', '), email: t.email || '', phone: t.phone || '', active: t.active });
    setErr('');
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setErr('Name is required');
    setBusy(true); setErr('');
    const payload = { ...form, subjects: form.subjects.split(',').map((s) => s.trim()).filter(Boolean) };
    try {
      if (editing === 'new') await api.teachers.create(payload);
      else await api.teachers.update(editing, payload);
      setEditing(null); await load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const toggle = async (t) => {
    await api.teachers.update(t.id, { active: !t.active }); await load();
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete teacher "${t.name}"?`)) return;
    try { await api.teachers.remove(t.id); await load(); } catch (e) { setErr(e.message); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input pl-9" placeholder="Search name or subject..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button className="btn-primary" onClick={openNew}><Plus size={16} /> Add teacher</button>
      </div>
      {err && <div className="alert-error">{err}</div>}

      <div className="card overflow-hidden">
        <div className="card-header">
          <div>
            <h2 className="section-title">Teacher directory</h2>
            <p className="muted mt-1">{filtered.length} teacher{filtered.length === 1 ? '' : 's'} shown</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead><tr>
              <th className="table-th">Name</th><th className="table-th">Subjects</th><th className="table-th">Status</th><th className="table-th">Contact</th><th className="table-th text-right">Actions</th>
            </tr></thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id}>
                  <td className="table-td font-medium text-slate-200">{t.name}</td>
                  <td className="table-td">
                    <div className="flex flex-wrap gap-1">
                      {(t.subjects || []).map((s) => <span key={s} className="badge bg-slate-800 text-slate-400">{s}</span>)}
                    </div>
                  </td>
                  <td className="table-td"><span className={`badge ${t.active ? 'bg-emerald-900/20 text-emerald-400 ring-1 ring-inset ring-emerald-700/30' : 'bg-slate-800 text-slate-400'}`}>{t.active ? 'Active' : 'Inactive'}</span></td>
                  <td className="table-td text-slate-400">{t.email || t.phone || '—'}</td>
                  <td className="table-td">
                    <div className="flex justify-end gap-1">
                      <button className="icon-btn" title="Edit" onClick={() => openEdit(t)}><Pencil size={17} /></button>
                      <button className="icon-btn" title={t.active ? 'Deactivate' : 'Activate'} onClick={() => toggle(t)}>
                        {t.active ? <UserX size={17} /> : <UserCheck size={17} />}
                      </button>
                      <button className="icon-btn hover:border-red-900/50 hover:bg-red-900/10 hover:text-red-400" title="Delete" onClick={() => remove(t)}><Trash2 size={17} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan="5" className="table-td text-center text-slate-500 py-8">No teachers found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!editing} title={editing === 'new' ? 'Add teacher' : 'Edit teacher'} onClose={() => setEditing(null)}>
        <form onSubmit={save} className="space-y-4">
          <div><label className="label">Full name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Subjects (comma separated)</label><input className="input" placeholder="Math, Physics" value={form.subjects} onChange={(e) => setForm({ ...form, subjects: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Email</label><input className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label className="label">Phone</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active</label>
          {err && <div className="alert-error">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
