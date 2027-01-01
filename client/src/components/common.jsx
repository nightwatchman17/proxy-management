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
        className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-blue-300 ${active ? 'text-blue-300' : ''}`}
      >
        {label}
        {active
          ? (dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)
          : <ArrowUpDown className="h-3 w-3 opacity-40" />}
      </button>
    </th>
  );
}

export function EmptyState({ title = 'No records found', description = 'Try adjusting your search or filters.', action = null, colSpan = null }) {
  const inner = (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-800 text-slate-400">
        <Inbox className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-300">{description}</p>}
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
  const color = over ? 'bg-red-500' : near ? 'bg-amber-500' : 'bg-blue-500';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.max(pct, value > 0 ? 8 : 0)}%` }} />
      </div>
      {showLabel && (
        <span className={`text-xs font-semibold tabular-nums ${over ? 'text-red-300' : near ? 'text-amber-300' : 'text-slate-300'}`}>
          {value}/{limit}
        </span>
      )}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, sub, tone = 'blue', onClick }) {
  const tones = {
    blue: 'bg-blue-950 text-blue-200 ring-blue-600/50',
    amber: 'bg-amber-950 text-amber-200 ring-amber-600/50',
    emerald: 'bg-emerald-950 text-emerald-200 ring-emerald-600/50',
    violet: 'bg-violet-950 text-violet-200 ring-violet-600/50',
    rose: 'bg-rose-950 text-rose-200 ring-rose-600/50',
  };
  return (
    <div
      onClick={onClick}
      className={`card p-4 sm:p-5 ${onClick ? 'cursor-pointer transition-colors hover:border-slate-400 hover:bg-[#34435b]' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">{label}</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-white sm:text-3xl">{value}</p>
          {sub && <p className="mt-1 text-xs text-slate-300">{sub}</p>}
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
