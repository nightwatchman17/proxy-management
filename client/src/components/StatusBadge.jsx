import React from 'react';

const styles = {
  ASSIGNED: 'bg-emerald-950 text-emerald-200 ring-1 ring-inset ring-emerald-600/60',
  UNASSIGNED: 'bg-amber-950 text-amber-200 ring-1 ring-inset ring-amber-600/60',
  APPROVED: 'bg-blue-950 text-blue-200 ring-1 ring-inset ring-blue-500/60',
  CANCELLED: 'bg-slate-700 text-slate-200 ring-1 ring-inset ring-slate-500/60',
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
