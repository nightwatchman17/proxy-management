import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox } from 'lucide-react';

export function SortTh({ label, sortKey, sort, onSort, className = '', align }) {
  const active = sort?.key === sortKey;
  const dir = active ? sort.dir : null;
  return (
    <th className={`table-th ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : ''} ${className}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-blue-700 ${active ? 'text-blue-700' : 'text-slate-600'}`}
      >
        {label}
        {active
          ? (dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)
          : <ArrowUpDown className="h-3 w-3 opacity-45" />}
      </button>
    </th>
  );
}

export function EmptyState({ title = 'No records found', description = 'Try adjusting your search or filters.', action = null, colSpan = null }) {
  const inner = (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200">
        <Inbox className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
  if (colSpan) {
    return <tr><td colSpan={colSpan} className="p-0">{inner}</td></tr>;
  }
  return inner;
}

export function LoadBar({ value, max, showLabel = true }) {
  const limit = Number.isFinite(max) && max > 0 ? max : 5;
  const pct = Math.min(100, Math.round((value / limit) * 100));
  const over = value > limit;
  const near = value === limit;
  const color = over ? 'bg-red-500' : near ? 'bg-amber-500' : 'bg-blue-600';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.max(pct, value > 0 ? 8 : 0)}%` }} />
      </div>
      {showLabel && (
        <span className={`text-xs font-semibold tabular-nums ${over ? 'text-red-700' : near ? 'text-amber-800' : 'text-slate-600'}`}>
          {value}/{limit}
        </span>
      )}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, sub, tone = 'blue', onClick }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600 ring-blue-100',
    amber: 'bg-amber-50 text-amber-600 ring-amber-100',
    emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    violet: 'bg-violet-50 text-violet-600 ring-violet-100',
    rose: 'bg-rose-50 text-rose-600 ring-rose-100',
  };
  return (
    <div
      onClick={onClick}
      className={`card p-4 transition-all sm:p-5 ${onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-card' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">{value}</p>
          {sub && <p className="mt-1 truncate text-xs text-slate-500" title={sub}>{sub}</p>}
        </div>
        {Icon && (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${tones[tone] || tones.blue}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
