import React, { useEffect, useMemo, useState } from 'react';
import {
  Users, UserX, ClipboardCheck, CheckCircle2, AlertCircle,
  RefreshCw, ArrowRight, CalendarDays, ChevronRight,
} from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import { formatDateLabel, DAY_FROM_DATE } from '../utils/format.js';
import { useAuth } from '../auth/AuthContext.jsx';

function SummaryCard({ icon: Icon, label, value, hint, tone = 'slate', onClick }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-700 ring-blue-100',
    emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    rose: 'bg-rose-50 text-rose-700 ring-rose-200',
    amber: 'bg-amber-50 text-amber-700 ring-amber-200',
    slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  };
  const iconTone = tones[tone] || tones.slate;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`card p-5 text-left ${onClick ? 'transition-colors hover:border-blue-300 hover:bg-blue-50/70' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-700">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
          {hint ? <p className="mt-1.5 text-xs text-slate-600">{hint}</p> : null}
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${iconTone}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Tag>
  );
}

function ActionRow({ icon: Icon, title, description, onClick, tone = 'blue' }) {
  const toneClass = tone === 'rose'
    ? 'bg-rose-50 text-rose-700 ring-rose-200'
    : tone === 'emerald'
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : 'bg-blue-50 text-blue-700 ring-blue-100';
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3.5 text-left transition-colors hover:border-blue-300 hover:bg-slate-100"
    >
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${toneClass}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        <p className="mt-0.5 text-xs text-slate-600">{description}</p>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
    </button>
  );
}

export default function Dashboard({ date, onNavigate }) {
  const { canEdit } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const d = await api.dashboard.daily(date);
      setData(d);
    } catch (e) {
      setError(e.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const day = data?.day || DAY_FROM_DATE(date);
  const isWeekend = day === 'Friday' || day === 'Saturday';
  const absentList = useMemo(() => (data?.absentList || []).slice(0, 8), [data]);
  const hasMoreAbsences = (data?.absentList || []).length > absentList.length;
  const needsAttention = (data?.byStatus?.UNASSIGNED || 0) > 0;

  const summaryLine = isWeekend
    ? 'Weekend. You can still review absences and proxy records for this date.'
    : `${data?.todayRoutineCount ?? 0} regular class slots are scheduled for this day.`;

  return (
    <div className="space-y-5">
      <div className="card border-[#d6c3a7] bg-gradient-to-br from-[#f8f1e5] via-[#f3e9d8] to-[#ebdec7] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
              <CalendarDays className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">Today overview</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                {day}
                <span className="text-slate-500"> · </span>
                <span className="text-slate-800">{formatDateLabel(date)}</span>
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-600">{summaryLine}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button type="button" className={canEdit ? 'btn-primary' : 'btn-secondary'} onClick={() => onNavigate?.('absences')}>
              <UserX className="h-4 w-4" />
              {canEdit ? 'Mark absences' : 'View absences'}
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={UserX}
          label="Absent today"
          value={loading && !data ? '—' : (data?.absentTeachers ?? 0)}
          hint={data?.absentTeachers ? 'Teachers marked absent' : 'No absences marked'}
          tone="rose"
          onClick={() => onNavigate?.('absences')}
        />
        <SummaryCard
          icon={ClipboardCheck}
          label="Proxy assignments"
          value={loading && !data ? '—' : (data?.assignments ?? 0)}
          hint="Active assignments for this date"
          tone="blue"
          onClick={() => onNavigate?.('assignments')}
        />
        <SummaryCard
          icon={AlertCircle}
          label="Needs attention"
          value={loading && !data ? '—' : (data?.byStatus?.UNASSIGNED ?? 0)}
          hint={needsAttention ? 'Unassigned classes need a proxy' : 'All active proxies are assigned'}
          tone={needsAttention ? 'amber' : 'emerald'}
          onClick={() => onNavigate?.('assignments')}
        />
        <SummaryCard
          icon={Users}
          label="Active teachers"
          value={loading && !data ? '—' : (data?.activeTeachers ?? 0)}
          hint={`${data?.totalTeachers ?? 0} total teachers`}
          tone="slate"
          onClick={() => onNavigate?.('teachers')}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <div className="card xl:col-span-3">
          <div className="card-header">
            <div>
              <h3 className="section-title">Today's absences</h3>
              <p className="mt-1 text-xs text-slate-600">A quick view of who is absent on the selected date.</p>
            </div>
            <span className="badge bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200">
              {data?.absentTeachers ?? 0}
            </span>
          </div>

          {(data?.absentList || []).length === 0 ? (
            <div className="px-5 py-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-700">No absences marked</p>
              <p className="mt-1 text-xs text-slate-600">When teachers are marked absent, they will appear here.</p>
              <button type="button" className="btn-secondary mt-4" onClick={() => onNavigate?.('absences')}>
                <UserX className="h-4 w-4" /> {canEdit ? 'Mark absences' : 'View absences'}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {absentList.map((a) => (
                <div key={a.id || a.teacherId} className="flex items-start justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-slate-800">{a.teacherName}</p>
                      {a.empId ? <span className="font-mono text-xs text-slate-600">{a.empId}</span> : null}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{a.reason || 'No reason added'}</p>
                  </div>
                  <span className="badge bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200">Absent</span>
                </div>
              ))}
              {hasMoreAbsences && (
                <div className="px-5 py-3">
                  <button type="button" className="text-sm font-medium text-blue-700 hover:text-blue-800" onClick={() => onNavigate?.('absences')}>
                    View all absences →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card p-5 xl:col-span-2">
          <div>
            <h3 className="section-title">Quick actions</h3>
            <p className="mt-1 text-xs text-slate-600">Go straight to the task you need.</p>
          </div>

          <div className="mt-4 space-y-3">
            <ActionRow
              icon={UserX}
              title={canEdit ? 'Mark absences' : 'View absences'}
              description={canEdit ? 'Select absent teachers for the chosen date.' : 'See who is absent on the chosen date (read-only).'}
              onClick={() => onNavigate?.('absences')}
              tone="rose"
            />
            <ActionRow
              icon={ClipboardCheck}
              title="Review proxy assignments"
              description={!canEdit ? 'View saved proxy assignments for the chosen date.' : (needsAttention ? `${data?.byStatus?.UNASSIGNED ?? 0} class${(data?.byStatus?.UNASSIGNED ?? 0) === 1 ? '' : 'es'} still need a proxy.` : 'Check, approve, or adjust today\'s proxy plan.')}
              onClick={() => onNavigate?.('assignments')}
              tone={needsAttention ? 'amber' : 'blue'}
            />
            <ActionRow
              icon={Users}
              title="View teachers"
              description="See teacher details, routines, and proxy totals."
              onClick={() => onNavigate?.('teachers')}
              tone="emerald"
            />
          </div>

          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Status</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="pill">Approved: {data?.byStatus?.APPROVED ?? 0}</span>
              <span className="pill">Assigned: {data?.byStatus?.ASSIGNED ?? 0}</span>
              <span className="pill">Unassigned: {data?.byStatus?.UNASSIGNED ?? 0}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
