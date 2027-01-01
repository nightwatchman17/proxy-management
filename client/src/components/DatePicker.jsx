import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { DAY_FROM_DATE, formatDateLabel, shiftDate, todayLocalISO } from '../utils/format.js';

export default function DatePicker({ date, onChange, className = '' }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    const focusTimer = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      clearTimeout(focusTimer);
    };
  }, [open]);

  const apply = (next) => {
    if (!next) return;
    onChange(next);
    setOpen(false);
  };

  return (
    <div className={`relative ${className}`} ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Choose working date"
        className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-slate-600 hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:text-sm"
      >
        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span className="whitespace-nowrap">{formatDateLabel(date)}</span>
        <span className="hidden rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-300 sm:inline">
          {DAY_FROM_DATE(date)?.slice(0, 3)}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl shadow-slate-950/60"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              className="icon-btn !h-8 !w-8"
              onClick={() => apply(shiftDate(date, -1))}
              aria-label="Previous day"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              ref={inputRef}
              type="date"
              value={date}
              onChange={(e) => apply(e.target.value)}
              className="input h-8 flex-1 text-center text-sm"
              aria-label="Working date"
            />
            <button
              type="button"
              className="icon-btn !h-8 !w-8"
              onClick={() => apply(shiftDate(date, 1))}
              aria-label="Next day"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-secondary !px-2 !py-1.5 text-xs" onClick={() => apply(todayLocalISO())}>
              Today
            </button>
            <button type="button" className="btn-secondary !px-2 !py-1.5 text-xs" onClick={() => apply(shiftDate(todayLocalISO(), -1))}>
              Yesterday
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2 text-[11px] text-slate-500">
            <span>{DAY_FROM_DATE(date) || '—'}</span>
            <button type="button" className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300" onClick={() => setOpen(false)}>
              <X className="h-3 w-3" /> Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
