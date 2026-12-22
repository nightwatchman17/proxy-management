import React from 'react';

const styles = {
  ASSIGNED: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/25',
  UNASSIGNED: 'bg-amber-500/15 text-amber-300 ring-amber-400/25',
  APPROVED: 'bg-sky-500/15 text-sky-300 ring-sky-400/25',
  CANCELLED: 'bg-white/5 text-slate-400 ring-white/10',
};

export default function StatusBadge({ status }) {
  const s = status || 'UNASSIGNED';
  return <span className={`badge ring-1 ring-inset ${styles[s] || styles.UNASSIGNED}`}>{s}</span>;
}
