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
      await api.absences.set(date, [...selected], reason.trim());
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <section className="card overflow-hidden">
        <div className="card-header">
          <div>
            <h2 className="section-title">{date} · {dayName(date)}</h2>
            <p className="muted mt-1">Click a teacher to toggle absence for this date.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input className="input pl-11 sm:w-72" placeholder="Search teacher..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <span className="pill border-amber-900/30 bg-amber-900/10 text-amber-400">
              {selected.size} selected
            </span>
          </div>
        </div>
      </section>

      {err && <div className="alert-error">{err}</div>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {filtered.map((t) => {
          const on = selected.has(t.id);
          return (
            <button
              key={t.id}
              onClick={() => toggle(t.id)}
              className={`group relative rounded-lg border p-4 text-left transition-colors ${
                on
                  ? 'border-amber-600/50 bg-amber-900/10'
                  : 'border-slate-800 bg-slate-900/50 hover:border-slate-600 hover:bg-slate-800/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg text-sm font-semibold ${
                  on ? 'bg-amber-600/20 text-amber-400 border border-amber-600/30' : 'bg-blue-600/10 text-blue-400 border border-blue-600/20'
                }`}>
                  {t.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                </div>
                {on && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-600 text-white">
                    <Check size={14} />
                  </span>
                )}
              </div>
              <div className="mt-3 truncate text-base font-semibold text-slate-100">{t.name}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(t.subjects || []).slice(0, 2).map((s) => (
                  <span key={s} className="badge bg-slate-800 text-slate-400 ring-1 ring-inset ring-slate-700">{s}</span>
                ))}
              </div>
            </button>
          );
        })}
        {filtered.length === 0 && <p className="muted col-span-full py-10 text-center">No active teachers match your search.</p>}
      </div>

      <section className="card p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-base text-slate-400">
            <UserMinus size={19} className="shrink-0 text-amber-400" />
            <input className="input sm:w-96" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <button className="btn-primary" disabled={busy} onClick={save}>
            {busy ? 'Saving...' : 'Save & generate proxies'} <ArrowRight size={17} />
          </button>
        </div>
      </section>
    </div>
  );
}
