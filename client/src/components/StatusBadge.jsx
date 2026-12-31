import React from 'react';

const styles = {
  ASSIGNED: 'bg-emerald-900/20 text-emerald-400 ring-1 ring-inset ring-emerald-700/30',
  UNASSIGNED: 'bg-amber-900/20 text-amber-400 ring-1 ring-inset ring-amber-700/30',
  APPROVED: 'bg-blue-900/20 text-blue-400 ring-1 ring-inset ring-blue-700/30',
  CANCELLED: 'bg-white/5 text-slate-500 ring-1 ring-inset ring-white/10',
};

export default function StatusBadge({ status }) {
  const s = status || 'UNASSIGNED';
  return <span className={`badge ${styles[s] || styles.UNASSIGNED}`}>{s}</span>;
}
