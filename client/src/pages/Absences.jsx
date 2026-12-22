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
            <span className="pill border-amber-400/25 bg-amber-500/10 text-amber-300">
              {selected.size} selected
            </span>
          </div>
        </div>
        <div className="px-6 py-4 text-sm text-slate-400">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-brand-400 shadow-[0_0_8px_rgba(52,211,163,0.8)]" />
            Selected teachers will be marked absent for proxy generation.
          </span>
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
              className={`group relative rounded-2xl border p-5 text-left transition-all duration-150 hover:-translate-y-0.5 ${
                on
                  ? 'border-red-400/40 bg-red-500/10 shadow-[0_0_0_1px_rgba(248,113,113,0.15),0_12px_30px_-12px_rgba(248,113,113,0.35)]'
                  : 'border-white/10 bg-[#162321] shadow-sm hover:border-brand-400/35 hover:bg-[#192a27] hover:shadow-glow'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold ${on ? 'bg-red-500/20 text-red-300 ring-1 ring-red-400/30' : 'bg-brand-500/15 text-brand-300 ring-1 ring-brand-400/20'}`}>
                  {t.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                </div>
                {on && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-white shadow-[0_0_10px_rgba(248,113,113,0.5)]">
                    <Check size={14} />
                  </span>
                )}
              </div>
              <div className="mt-4 truncate text-base font-semibold text-slate-100">{t.name}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(t.subjects || []).slice(0, 2).map((s) => (
                  <span key={s} className="badge bg-white/5 text-slate-400 ring-1 ring-inset ring-white/10">{s}</span>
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
