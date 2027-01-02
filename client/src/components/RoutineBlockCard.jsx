import React from 'react';
import { Pencil } from 'lucide-react';
import {
  DAY_SHORT, formatCompactRange, resolvePeriodTimeMap,
} from '../utils/routineUi.js';

const DAYS_BASE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

function slotTitle(slot) {
  const parts = [
    `Class ${slot.className}${slot.section ? `-${slot.section}` : ''}`,
    slot.subject,
    `${slot.startTime}–${slot.endTime}`,
  ];
  if (slot.room) parts.push(`Room ${slot.room}`);
  return parts.filter(Boolean).join(' · ');
}

/**
 * Read-only Excel-style weekly routine table:
 * - Left vertical subject label spanning all rows (like Excel A2:A10 merge)
 * - Merged teacher header across `*` and Sun..Thu
 * - `*` | Sun | Mon | Tue | Wed | Thu columns, periods 1..7 rows with bell times
 */
export default function RoutineBlockCard({ block, highlightQuery = '', onEdit, onCellClick }) {
  const days = React.useMemo(() => {
    const out = [...DAYS_BASE];
    if (block.cellMap.Friday || block.days?.includes('Friday')) out.push('Friday');
    if (block.cellMap.Saturday || block.days?.includes('Saturday')) out.push('Saturday');
    return out;
  }, [block]);

  const periods = block.periods?.length ? block.periods : [1, 2, 3, 4, 5, 6, 7];
  const rowSpanTotal = 2 + periods.length;
  const dayColSpan = 1 + days.length; // period column + day columns
  const q = String(highlightQuery || '').trim().toLowerCase();

  const periodTimes = React.useMemo(
    () => resolvePeriodTimeMap(block.slots, periods, block.shift),
    [block.slots, periods, block.shift],
  );

  const teacherMatches = Boolean(q) && (
    block.teacherName.toLowerCase().includes(q)
    || String(block.empId || '').toLowerCase().includes(q)
    || String(block.subject || '').toLowerCase().includes(q)
  );

  const showSubline = Boolean(block.empId) || !block.teacherActive;

  return (
    <div className={`flex flex-col overflow-hidden rounded-lg border bg-[#fbf6ee] shadow-sm transition-colors ${teacherMatches ? 'border-blue-500 ring-1 ring-blue-300' : 'border-slate-300'}`}>
      {/* Card actions bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className={`badge ${block.version === 'NDMSC' ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200' : 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200'}`}>
          {block.version}
        </span>
        {onEdit && (
          <button
            type="button"
            onClick={() => onEdit(block)}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
            title={`Edit ${block.teacherName}'s routine`}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit routine
          </button>
        )}
      </div>

      {/* Excel matrix */}
      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-center">
          <colgroup>
            <col style={{ width: '34px' }} />
            <col style={{ width: '98px' }} />
            {days.map((d) => <col key={d} />)}
          </colgroup>
          <tbody>
            {/* Merged teacher header row */}
            <tr>
              <th
                rowSpan={rowSpanTotal}
                scope="rowgroup"
                title={`Subject: ${block.subject || '—'}`}
                className="border border-slate-300 bg-slate-100 px-1 py-2 text-xs font-bold uppercase tracking-wider text-slate-800 align-middle"
              >
                <span className="inline-block max-h-[240px] overflow-hidden text-ellipsis [writing-mode:vertical-rl] rotate-180">
                  {block.subject || 'Routine'}
                </span>
              </th>
              <th
                colSpan={dayColSpan}
                className="border border-slate-300 bg-[#fbf6ee] px-2 py-2 text-center align-middle"
              >
                <div className="text-sm font-bold leading-snug text-slate-900">{block.teacherName}</div>
                {showSubline && (
                  <div className="mt-0.5 text-xs font-medium text-slate-600">
                    {block.empId ? `Emp ID ${block.empId}` : ''}
                    {!block.teacherActive ? `${block.empId ? ' · ' : ''}Inactive` : ''}
                  </div>
                )}
              </th>
            </tr>

            {/* * | Sun | Mon | Tue | Wed | Thu */}
            <tr>
              <th className="border border-slate-300 bg-slate-100 px-1 py-1.5 text-xs font-bold text-slate-800">*</th>
              {days.map((d) => (
                <th key={d} title={d} className="border border-slate-300 bg-slate-100 px-1 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-800">
                  {DAY_SHORT[d] || d}
                </th>
              ))}
            </tr>

            {/* Periods 1..7 */}
            {periods.map((p) => {
              const rowBell = periodTimes[p];
              const rowBellText = rowBell ? formatCompactRange(rowBell[0], rowBell[1]) : '';
              return (
                <tr key={p}>
                  <th
                    scope="row"
                    title={rowBell ? `Period ${p}: ${rowBell[0]}–${rowBell[1]}` : `Period ${p}`}
                    className="border border-slate-300 bg-slate-50 px-1 py-1 align-middle"
                  >
                    <span className="block text-xs font-bold leading-tight text-slate-800">{p}</span>
                    {rowBellText && <span className="block whitespace-nowrap text-xs font-normal leading-tight text-slate-600">{rowBellText}</span>}
                  </th>
                  {days.map((d) => {
                    const cellSlots = block.cellMap[d]?.[p] || [];
                    const cellEmpty = cellSlots.length === 0;
                    const interactive = Boolean(onCellClick);
                    const baseTip = cellEmpty
                      ? `${d} · Period ${p}${rowBell ? ` (${rowBell[0]}–${rowBell[1]})` : ''}: Free`
                      : cellSlots.map(slotTitle).join('\n');
                    const cellTip = interactive
                      ? (cellEmpty ? `${baseTip} — click to add a class` : `${baseTip}\n\nClick to edit this cell`)
                      : baseTip;
                    return (
                      <td
                        key={d}
                        onClick={interactive ? () => onCellClick(block, d, p) : undefined}
                        title={cellTip}
                        className={`${interactive ? 'cursor-pointer' : 'cursor-default'} border border-slate-300 px-1 py-1.5 align-middle transition-colors ${cellEmpty ? 'bg-transparent' : 'bg-blue-50/50'} ${interactive ? 'hover:bg-slate-100' : ''}`}
                      >
                        {cellEmpty ? (
                          <div className="min-h-[24px]" />
                        ) : (
                          <div className="space-y-1">
                            {cellSlots.map((s) => {
                              const cellMatch = Boolean(q) && (
                                s.className.toLowerCase().includes(q)
                                || String(s.section || '').toLowerCase().includes(q)
                                || String(s.room || '').toLowerCase().includes(q)
                              );
                              const customTime = s.startTime !== rowBell?.[0] || s.endTime !== rowBell?.[1];
                              return (
                                <div key={s.id} className={`rounded px-0.5 py-0.5 leading-tight ${cellMatch ? 'bg-blue-100 text-slate-900 ring-1 ring-blue-300' : ''}`}>
                                  <span className="block break-words text-xs font-bold text-slate-900">{s.className}{s.section ? ` ${s.section}` : ''}</span>
                                  {s.subject && s.subject !== block.subject && (
                                    <span className="block text-xs text-slate-600">{s.subject}</span>
                                  )}
                                  {customTime && (
                                    <span className="block text-xs text-amber-800">{formatCompactRange(s.startTime, s.endTime)}</span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
