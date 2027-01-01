import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { DAY_FROM_DATE, addMonths, formatDateLabel, isValidDateString, monthLabel, shiftDate, startOfMonth, todayLocalISO } from '../utils/format.js';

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
        className="group inline-flex items-center gap-2 rounded-lg border border-slate-500 bg-[#253244] px-2.5 py-1.5 text-left shadow-sm transition-colors hover:border-slate-400 hover:bg-[#2e3c51] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:gap-3 sm:px-3"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-700 text-white">
          <CalendarDays className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="hidden text-xs font-medium text-slate-300 sm:block">Working date</p>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap text-xs font-semibold text-white sm:text-sm">{formatDateLabel(selected)}</span>
            <span className="hidden rounded bg-slate-700 px-1.5 py-0.5 text-xs font-medium text-slate-100 md:inline">{dayName?.slice(0, 3)}</span>
          </div>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-300 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-500 bg-[#243044] p-4 shadow-2xl shadow-black/60"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-700 pb-3">
            <div>
              <p className="text-base font-semibold text-slate-100">Select date</p>
              <p className="mt-0.5 text-sm text-slate-300">{dayName} · {formatDateLabel(selected)}</p>
            </div>
            <button
              type="button"
              className="rounded-md border border-slate-600 bg-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-600"
              onClick={() => apply(today)}
            >
              Today
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button type="button" className="icon-btn !h-9 !w-9" onClick={() => setViewMonth((m) => addMonths(m, -1) || m)} aria-label="Previous month">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-base font-semibold text-slate-100">{monthLabel(monthStart)}</div>
            <button type="button" className="icon-btn !h-9 !w-9" onClick={() => setViewMonth((m) => addMonths(m, 1) || m)} aria-label="Next month">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-7 gap-1">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1 text-center text-xs font-semibold text-slate-400">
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
                      ? 'bg-blue-600 font-semibold text-white'
                      : isToday
                        ? 'bg-slate-700 font-semibold text-blue-300 ring-1 ring-inset ring-blue-400/50 hover:bg-slate-600'
                        : cell.inMonth
                          ? 'font-medium text-slate-100 hover:bg-slate-700'
                          : 'text-slate-500 hover:bg-slate-800 hover:text-slate-300',
                  ].join(' ')}
                  aria-pressed={isSelected}
                  aria-label={formatDateLabel(cell.iso)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-700 pt-3">
            <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={() => jumpDays(-1)}>Previous day</button>
            <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={() => jumpDays(1)}>Next day</button>
            <div className="ml-auto text-xs font-medium text-slate-300">{selected === today ? 'Today' : formatDateLabel(today)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
