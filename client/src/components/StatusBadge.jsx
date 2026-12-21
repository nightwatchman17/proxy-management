import React from 'react';

const styles = {
  ASSIGNED: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  UNASSIGNED: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  APPROVED: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  CANCELLED: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',
};

export default function StatusBadge({ status }) {
  const s = status || 'UNASSIGNED';
  return <span className={`badge ${styles[s] || styles.UNASSIGNED}`}>{s}</span>;
}
