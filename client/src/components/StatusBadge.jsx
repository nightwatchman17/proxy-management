import React from 'react';

const styles = {
  ASSIGNED: 'bg-emerald-950/60 text-emerald-300 ring-1 ring-inset ring-emerald-700/40',
  UNASSIGNED: 'bg-amber-950/60 text-amber-300 ring-1 ring-inset ring-amber-700/40',
  APPROVED: 'bg-blue-950/70 text-blue-300 ring-1 ring-inset ring-blue-700/40',
  CANCELLED: 'bg-slate-800 text-slate-400 ring-1 ring-inset ring-slate-700',
};

const labels = {
  ASSIGNED: 'Assigned',
  UNASSIGNED: 'Unassigned',
  APPROVED: 'Approved',
  CANCELLED: 'Cancelled',
};

export default function StatusBadge({ status }) {
  const s = status || 'UNASSIGNED';
  return <span className={`badge ${styles[s] || styles.UNASSIGNED}`}>{labels[s] || s}</span>;
}
