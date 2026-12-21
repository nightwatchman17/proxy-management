import React, { useEffect, useState } from 'react';
import { History as HistoryIcon } from 'lucide-react';
import { repository as api } from '../repositories/index.js';
import StatusBadge from '../components/StatusBadge.jsx';

export default function History({ date }) {
  const [all, setAll] = useState([]);
  const [filter, setFilter] = useState(date);
  const [err, setErr] = useState('');

  useEffect(() => { api.assignments.list().then(setAll).catch((e) => setErr(e.message)); }, []);
  const rows = filter ? all.filter((a) => a.date === filter) : all;

  return (
    <div className="space-y-5">
      <div className="card p-5 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-900"><HistoryIcon size={18} /> Saved assignment history</div>
        <input type="date" className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      {err && <div className="rounded-lg bg-red-50 text-red-700 px-4 py-3 text-sm">{err}</div>}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px]">
            <thead><tr>
              <th className="table-th">Date</th><th className="table-th">Absent teacher</th><th className="table-th">Class</th><th className="table-th">Subject</th>
              <th className="table-th">Time</th><th className="table-th">Proxy</th><th className="table-th">Status</th><th className="table-th">Updated</th>
            </tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="table-td text-slate-600">{a.date}</td>
                  <td className="table-td font-medium">{a.absentTeacherName}</td>
                  <td className="table-td">{a.className}</td>
                  <td className="table-td">{a.subject}</td>
                  <td className="table-td font-mono text-xs">{a.startTime}–{a.endTime}</td>
                  <td className="table-td">{a.proxyTeacherName || '—'}</td>
                  <td className="table-td"><StatusBadge status={a.status} /></td>
                  <td className="table-td text-xs text-slate-500">{a.updatedAt ? new Date(a.updatedAt).toLocaleString() : '—'}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan="8" className="table-td text-center text-slate-500 py-10">No saved assignments for this date.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
