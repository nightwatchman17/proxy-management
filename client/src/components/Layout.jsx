import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarClock,
  UserX,
  ClipboardCheck,
  History,
  RotateCcw,
  Menu,
  X,
  GraduationCap,
  LogOut,
  BarChart3,
} from 'lucide-react';
import { todayLocalISO, formatDateLabel } from '../utils/format.js';
import DatePicker from './DatePicker.jsx';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, desc: "Today's summary and quick actions" },
  { id: 'teachers', label: 'Teachers', icon: Users, desc: 'Teacher list, details, and proxy totals' },
  { id: 'routines', label: 'Routines', icon: CalendarClock, desc: 'Class schedules and routine slots' },
  { id: 'absences', label: 'Absences', icon: UserX, desc: 'Mark absent teachers and generate proxies' },
  { id: 'summary', label: 'Summary', icon: BarChart3, desc: 'Teacher-wise proxy and absence summary' },
  { id: 'assignments', label: 'Assignments', icon: ClipboardCheck, desc: 'Review, approve, and save proxy assignments' },
  { id: 'history', label: 'History', icon: History, desc: 'Saved proxy assignment records' },
];

export default function Layout({
  active,
  onNavigate,
  date,
  onDateChange,
  onReset,
  onSignOut,
  stagedCount = 0,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const currentNav = NAV.find((n) => n.id === active) || NAV[0];

  const go = (id) => {
    setMobileOpen(false);
    onNavigate(id);
  };

  const renderNavButtons = (extraClass = '') => (
    <nav className={`space-y-1 ${extraClass}`}>
      {NAV.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => go(item.id)}
            className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-200 hover:bg-slate-700 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3">
              <Icon className={`h-4 w-4 ${isActive ? 'text-white' : 'text-slate-300'}`} />
              {item.label}
            </span>
            {item.id === 'assignments' && stagedCount > 0 && (
              <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-xs font-bold leading-none text-white">
                {stagedCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#253244]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-slate-600/60 bg-[#1e293b] md:flex">
        <div className="flex h-16 items-center gap-3 border-b border-slate-600/60 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-50">Proxy Management</p>
            <p className="text-xs text-slate-300">School cover planner</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          {renderNavButtons()}
        </div>
        <div className="border-t border-slate-600/60 p-4">
          <div className="rounded-lg border border-slate-600/60 bg-[#2e3c51] p-3">
            <p className="text-xs font-semibold text-slate-300">Selected date</p>
            <p className="mt-1 text-sm font-medium text-white">{formatDateLabel(date)}</p>
          </div>
        </div>
      </aside>

      <div className="md:pl-60">
        {/* Header — exact h-16 so sticky sub-bars at top-16 always sit flush below it */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-600/60 bg-[#1e293b] px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="icon-btn md:hidden"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-slate-100 sm:text-lg">{currentNav.label}</h1>
              <p className="hidden truncate text-xs text-slate-300 sm:block">{currentNav.desc}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <DatePicker date={date} onChange={onDateChange} />
            <button
              type="button"
              onClick={onReset}
              className="icon-btn"
              title="Reset data to the original workbook"
              aria-label="Reset data"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="icon-btn"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Mobile navigation drawer (absolute so header stays exactly h-16) */}
          {mobileOpen && (
            <div className="absolute inset-x-0 top-16 z-40 border-b border-slate-700/60 bg-[#1e293b] p-3 shadow-2xl md:hidden">
              {renderNavButtons()}
              <div className="mt-2 flex items-center justify-between px-3 pt-2 text-xs text-slate-300">
                <span>Selected: {formatDateLabel(date)}</span>
                <button type="button" className="font-semibold text-blue-300" onClick={() => { onDateChange(todayLocalISO()); setMobileOpen(false); }}>
                  Jump to today
                </button>
              </div>
            </div>
          )}
        </header>

        <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
