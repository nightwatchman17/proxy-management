import React from 'react';

const styles = {
  ASSIGNED: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200',
  UNASSIGNED: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
  APPROVED: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200',
  CANCELLED: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300',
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
