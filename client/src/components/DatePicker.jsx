import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { DAY_FROM_DATE, addMonths, formatDateLabel, isValidDateString, monthLabel, shiftDate, startOfMonth, todayLocalISO } from '../utils/format.js';
import { useAuth } from '../auth/AuthContext.jsx';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function buildCalendarDays(monthStart) {
  if (!isValidDateString(monthStart)) return [];
  const first = new Date(`${monthStart}T00:00:00Z`);
  const firstWeekday = first.getUTCDay(); // 0 Sun
  const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const prevMonthLast = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 0)).getUTCDate();

  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const dayOffset = i - firstWeekday + 1;
    let cellDate;
    let inMonth = true;
    if (dayOffset < 1) {
      inMonth = false;
      const d = prevMonthLast + dayOffset;
      cellDate = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - 1, d));
    } else if (dayOffset > daysInMonth) {
      inMonth = false;
      cellDate = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, dayOffset - daysInMonth));
    } else {
      cellDate = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), dayOffset));
    }
    const iso = cellDate.toISOString().slice(0, 10);
    cells.push({ iso, day: cellDate.getUTCDate(), inMonth });
  }
  return cells;
}

export default function DatePicker({ date, onChange, className = '' }) {
  const { canEdit } = useAuth();
  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(isValidDateString(date) ? date : todayLocalISO()));
  const wrapRef = useRef(null);

  useEffect(() => {
    if (open) setViewMonth(startOfMonth(isValidDateString(date) ? date : todayLocalISO()));
  }, [open, date]);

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
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const today = todayLocalISO();
  const selected = isValidDateString(date) ? date : today;
  const monthStart = viewMonth || startOfMonth(selected);
  const days = useMemo(() => buildCalendarDays(monthStart), [monthStart]);
  const dayName = DAY_FROM_DATE(selected);

  const apply = (next) => {
    if (!isValidDateString(next)) return;
    onChange(next);
    setOpen(false);
  };

  const jumpDays = (n) => {
    const next = shiftDate(selected, n);
    if (next) apply(next);
  };

  return (
    <div className={`relative ${className}`} ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Choose working date"
        className="group inline-flex items-center gap-2 rounded-xl border border-[#d6bf9e] bg-[#f8f0e3] px-2.5 py-1.5 text-left shadow-[0_2px_6px_rgba(0,0,0,0.18)] transition-all hover:border-[#c4a47b] hover:bg-[#f1e4d0] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d8a868] sm:gap-3 sm:px-3"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-sm">
          <CalendarDays className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="hidden text-xs font-medium text-[#5c4530] sm:block">Working date</p>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-xs font-semibold text-[#2b1c10] sm:text-sm">{formatDateLabel(selected)}</span>
            <span className="hidden rounded bg-[#e8d8bf] px-1.5 py-0.5 text-xs font-semibold text-[#4a3320] md:inline">{dayName?.slice(0, 3)}</span>
          </div>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-[#5c4530] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#cbb79b] bg-[#fbf6ee] p-4 shadow-2xl shadow-[#1b1108]/25"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#e2d6c3] pb-3">
            <div>
              <p className="text-base font-bold text-slate-900">Select date</p>
              <p className="mt-0.5 text-xs font-medium text-slate-600">{dayName} · {formatDateLabel(selected)}</p>
            </div>
            <button
              type="button"
              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
              onClick={() => apply(today)}
            >
              Today
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" className="icon-btn !h-9 !w-9" onClick={() => setViewMonth((m) => addMonths(m, -1) || m)} aria-label="Previous month">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-base font-semibold text-slate-900">{monthLabel(monthStart)}</div>
            <button type="button" className="icon-btn !h-9 !w-9" onClick={() => setViewMonth((m) => addMonths(m, 1) || m)} aria-label="Next month">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-7 gap-1">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1 text-center text-xs font-semibold text-slate-500">
                {wd}
              </div>
            ))}
            {days.map((cell) => {
              const isSelected = cell.iso === selected;
              const isToday = cell.iso === today;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => apply(cell.iso)}
                  className={[
                    'flex h-10 items-center justify-center rounded-lg text-sm transition-colors',
                    isSelected
                      ? 'bg-blue-600 font-semibold text-white shadow-sm'
                      : isToday
                        ? 'bg-blue-50 font-semibold text-blue-700 ring-1 ring-inset ring-blue-200 hover:bg-blue-100'
                        : cell.inMonth
                          ? 'font-medium text-slate-700 hover:bg-slate-100'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
                  ].join(' ')}
                  aria-pressed={isSelected}
                  aria-label={formatDateLabel(cell.iso)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {!canEdit && (
            <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">
              Viewing only — changing the date affects your screen and is not saved.
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#e2d6c3] pt-3">
            <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={() => jumpDays(-1)}>Previous day</button>
            <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={() => jumpDays(1)}>Next day</button>
            <div className="ml-auto text-xs font-medium text-slate-500">{selected === today ? 'Today' : formatDateLabel(today)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
