import React, { useEffect, useState } from 'react';
import { History as HistoryIcon, AlertCircle } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import StatusBadge from '../components/StatusBadge.jsx';

export default function History({ date }) {
  const [all, setAll] = useState([]);
  const [filter, setFilter] = useState(date);
  const [err, setErr] = useState('');

  useEffect(() => { api.assignments.list().then(setAll).catch((e) => setErr(e.message)); }, []);
  const rows = filter ? all.filter((a) => a.date === filter) : all;

  return (
    <div className="space-y-6">
      <section className="card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-600/10 text-blue-400">
              <HistoryIcon size={20} />
            </div>
            <div>
              <h2 className="section-title">Saved assignment history</h2>
              <p className="muted mt-1">Review saved proxy decisions by date</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium text-slate-400">Filter date</label>
            <input type="date" className="input w-auto min-w-[11rem]" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
        </div>
      </section>

      {err && <div className="alert-error"><AlertCircle size={18} className="shrink-0" />{err}</div>}

      <div className="card overflow-hidden">
        <div className="card-header">
          <div>
            <h2 className="section-title">Assignments</h2>
            <p className="muted mt-1">{rows.length} record{rows.length === 1 ? '' : 's'} found</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table min-w-[1000px]">
            <thead><tr>
              <th className="table-th">Date</th><th className="table-th">Absent teacher</th><th className="table-th">Class</th><th className="table-th">Subject</th>
              <th className="table-th">Time</th><th className="table-th">Proxy</th><th className="table-th">Status</th><th className="table-th">Updated</th>
            </tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td className="table-td text-slate-400">{a.date}</td>
                  <td className="table-td font-medium text-slate-200">{a.absentTeacherName}</td>
                  <td className="table-td">{a.className}</td>
                  <td className="table-td">{a.subject}</td>
                  <td className="table-td font-mono text-sm">{a.startTime}–{a.endTime}</td>
                  <td className="table-td">{a.proxyTeacherName || '—'}</td>
                  <td className="table-td"><StatusBadge status={a.status} /></td>
                  <td className="table-td text-slate-400">{a.updatedAt ? new Date(a.updatedAt).toLocaleString() : '—'}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan="8" className="table-td py-10 text-center text-slate-500">No saved assignments for this date.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
