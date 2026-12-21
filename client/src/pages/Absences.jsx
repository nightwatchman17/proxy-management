import React, { useEffect, useMemo, useState } from 'react';
import { Search, Check, UserMinus, ArrowRight } from 'lucide-react';
import { repository as api } from '../repositories/index.js';

const dayName = (date) => {
  const d = new Date(date + 'T00:00:00Z');
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()];
};

export default function Absences({ date, onDone }) {
  const [teachers, setTeachers] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api.teachers.list(), api.absences.list({ date })])
      .then(([t, a]) => { setTeachers(t); setSelected(new Set(a.map((x) => x.teacherId))); })
      .catch((e) => setErr(e.message));
  }, [date]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const active = teachers.filter((t) => t.active);
    if (!q) return active;
    return active.filter((t) => t.name.toLowerCase().includes(q) || (t.subjects || []).some((s) => s.toLowerCase().includes(q)));
  }, [teachers, search]);

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api.absences.set(date, [...selected]);
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium text-slate-900">{date} · {dayName(date)}</div>
          <div className="text-xs text-slate-500">Click a teacher to toggle absence for this date.</div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9 w-full sm:w-64" placeholder="Search teacher..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="rounded-lg bg-amber-50 text-amber-700 px-3 py-2 text-sm font-medium">
            {selected.size} selected
          </div>
        </div>
      </div>

      {err && <div className="rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm">{err}</div>}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {filtered.map((t) => {
          const on = selected.has(t.id);
          return (
            <button
              key={t.id}
              onClick={() => toggle(t.id)}
              className={`relative rounded-xl border p-4 text-left transition-all ${
                on ? 'border-red-300 bg-red-50 shadow-sm' : 'border-slate-200 bg-white hover:border-brand-300 hover:shadow-sm'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-semibold ${on ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-700'}`}>
                  {t.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                </div>
                {on && <span className="h-5 w-5 rounded-full bg-red-600 text-white flex items-center justify-center"><Check size={13} /></span>}
              </div>
              <div className="mt-3 text-sm font-medium text-slate-900 leading-tight">{t.name}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {(t.subjects || []).slice(0, 2).map((s) => <span key={s} className="text-[10px] rounded bg-slate-100 text-slate-600 px-1.5 py-0.5">{s}</span>)}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && <p className="col-span-full text-sm text-slate-500 py-8 text-center">No active teachers match your search.</p>}
      </div>

      <div className="card p-5 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <UserMinus size={16} className="text-amber-600" />
          <input className="input w-full sm:w-80" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <button className="btn-primary" disabled={busy} onClick={save}>
          {busy ? 'Saving...' : 'Save & generate proxies'} <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
