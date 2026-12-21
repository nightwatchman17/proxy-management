import React, { useEffect, useState } from 'react';
import { Users, UserMinus, ClipboardList, AlertTriangle, ArrowRight } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import StatusBadge from '../components/StatusBadge.jsx';

function Stat({ icon: Icon, label, value, tone = 'brand' }) {
  const tones = {
    brand: { tile: 'bg-brand-50 text-brand-600', bar: 'from-brand-500 to-brand-400' },
    amber: { tile: 'bg-amber-50 text-amber-600', bar: 'from-amber-500 to-amber-400' },
    emerald: { tile: 'bg-emerald-50 text-emerald-600', bar: 'from-emerald-500 to-emerald-400' },
    slate: { tile: 'bg-slate-100 text-slate-600', bar: 'from-slate-500 to-slate-400' },
  };
  const t = tones[tone] || tones.brand;
  return (
    <div className="card group relative overflow-hidden p-6 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-panel">
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${t.bar}`} />
      <div className="flex items-start gap-4">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${t.tile}`}>
          <Icon size={21} />
        </div>
        <div className="min-w-0">
          <div className="text-3xl font-semibold leading-tight text-slate-900">{value ?? '—'}</div>
          <div className="mt-1 text-sm font-medium text-slate-500">{label}</div>
        </div>
      </div>
    </div>
  );
}

export default function Dashboard({ date, onNavigate }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = () => api.dashboard.daily(date).then(setData).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [date]);

  return (
    <div className="space-y-7">
      {err && <div className="alert-error"><AlertTriangle size={18} className="shrink-0" />{err}</div>}

      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-950 via-slate-900 to-brand-900 p-7 text-white shadow-panel">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-300">Overview</p>
            <h2 className="mt-2 text-2xl font-semibold text-white">{date}</h2>
            <p className="mt-1 text-slate-300">A quick snapshot of the day&apos;s proxy workload.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => onNavigate('absences')}>Mark absence</button>
            <button className="btn-secondary" onClick={() => onNavigate('assignments')}>Review assignments</button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Users} label="Total teachers" value={data?.totalTeachers} />
        <Stat icon={Users} label="Active teachers" value={data?.activeTeachers} tone="emerald" />
        <Stat icon={UserMinus} label="Absent on selected date" value={data?.absentTeachers} tone="amber" />
        <Stat icon={ClipboardList} label="Assignments on selected date" value={data?.assignments} tone="slate" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="card-header">
            <div>
              <h2 className="section-title">Workload leaders</h2>
              <p className="muted mt-1">Regular + proxy classes</p>
            </div>
            <span className="pill">Top 5</span>
          </div>
          <div className="space-y-4 p-6">
            {(data?.busiest || []).map((b) => (
              <div key={b.teacherId} className="flex items-center gap-4">
                <div className="w-44 shrink-0 truncate text-base font-medium text-slate-700">{b.name}</div>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-400" style={{ width: `${Math.min(100, (b.total / 8) * 100)}%` }} />
                </div>
                <div className="w-10 text-right text-base font-semibold text-slate-900">{b.total}</div>
              </div>
            ))}
            {!data?.busiest?.length && <p className="muted">No routines found.</p>}
          </div>
        </section>

        <section className="card overflow-hidden">
          <div className="card-header">
            <div>
              <h2 className="section-title">Absences on {date}</h2>
              <p className="muted mt-1">Teachers unavailable for this date</p>
            </div>
            <button className="text-sm font-semibold text-brand-600 hover:text-brand-700" onClick={() => onNavigate('absences')}>
              <span className="inline-flex items-center gap-1">Manage <ArrowRight size={15} /></span>
            </button>
          </div>
          <div className="p-6">
            {data?.recentAbsences?.length ? (
              <div className="flex flex-wrap gap-2">
                {data.recentAbsences.map((a) => (
                  <span key={a.id} className="badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">{a.teacherName}</span>
                ))}
              </div>
            ) : <p className="muted">No absences recorded for this date.</p>}
            <div className="mt-6 flex flex-wrap gap-2">
              <button className="btn-secondary" onClick={() => onNavigate('absences')}>Mark absence</button>
              <button className="btn-primary" onClick={() => onNavigate('assignments')}>View assignments</button>
            </div>
          </div>
        </section>
      </div>

      {data?.byStatus && (
        <section className="card p-6">
          <h2 className="section-title mb-5 flex items-center gap-2"><AlertTriangle size={19} className="text-amber-500" /> Assignment status breakdown</h2>
          <div className="flex flex-wrap gap-3">
            {Object.entries(data.byStatus).map(([s, c]) => (
              <div key={s} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5">
                <StatusBadge status={s} /> <span className="text-base font-semibold text-slate-800">{c}</span>
              </div>
            ))}
            {Object.keys(data.byStatus).length === 0 && <p className="muted">No assignments saved yet.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
