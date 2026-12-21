import React, { useEffect, useState } from 'react';
import { Users, UserMinus, ClipboardList, AlertTriangle, ArrowRight } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import StatusBadge from '../components/StatusBadge.jsx';

function Stat({ icon: Icon, label, value, tone = 'brand' }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    slate: 'bg-slate-100 text-slate-600',
  };
  return (
    <div className="card p-5 flex items-start gap-4">
      <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${tones[tone]}`}><Icon size={20} /></div>
      <div>
        <div className="text-2xl font-semibold text-slate-900">{value ?? '—'}</div>
        <div className="text-xs text-slate-500 mt-0.5">{label}</div>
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
    <div className="space-y-6">
      {err && <div className="rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm">{err}</div>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat icon={Users} label="Total teachers" value={data?.totalTeachers} />
        <Stat icon={Users} label="Active teachers" value={data?.activeTeachers} tone="emerald" />
        <Stat icon={UserMinus} label="Absent on selected date" value={data?.absentTeachers} tone="amber" />
        <Stat icon={ClipboardList} label="Assignments on selected date" value={data?.assignments} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="card">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Workload leaders</h2>
            <span className="text-xs text-slate-500">Regular + proxy</span>
          </div>
          <div className="p-5 space-y-3">
            {(data?.busiest || []).map((b) => (
              <div key={b.teacherId} className="flex items-center gap-3">
                <div className="w-40 shrink-0 text-sm text-slate-700 truncate">{b.name}</div>
                <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-brand-500 rounded-full" style={{ width: `${Math.min(100, (b.total / 8) * 100)}%` }} />
                </div>
                <div className="w-12 text-right text-sm font-medium">{b.total}</div>
              </div>
            ))}
            {!data?.busiest?.length && <p className="text-sm text-slate-500">No routines found.</p>}
          </div>
        </section>

        <section className="card">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Absences on {date}</h2>
            <button className="text-sm text-brand-600 hover:underline flex items-center gap-1" onClick={() => onNavigate('absences')}>
              Manage <ArrowRight size={14} />
            </button>
          </div>
          <div className="p-5">
            {data?.recentAbsences?.length ? (
              <div className="flex flex-wrap gap-2">
                {data.recentAbsences.map((a) => (
                  <span key={a.id} className="badge bg-amber-50 text-amber-700 ring-1 ring-amber-200">{a.teacherName}</span>
                ))}
              </div>
            ) : <p className="text-sm text-slate-500">No absences recorded for this date.</p>}
            <div className="mt-5 flex gap-2">
              <button className="btn-secondary" onClick={() => onNavigate('absences')}>Mark absence</button>
              <button className="btn-primary" onClick={() => onNavigate('assignments')}>View assignments</button>
            </div>
          </div>
        </section>
      </div>

      {data?.byStatus && (
        <section className="card p-5">
          <h2 className="font-semibold text-slate-900 mb-4 flex items-center gap-2"><AlertTriangle size={18} /> Assignment status breakdown</h2>
          <div className="flex flex-wrap gap-3">
            {Object.entries(data.byStatus).map(([s, c]) => (
              <div key={s} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <StatusBadge status={s} /> <span className="text-sm font-medium">{c}</span>
              </div>
            ))}
            {Object.keys(data.byStatus).length === 0 && <p className="text-sm text-slate-500">No assignments saved yet.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
