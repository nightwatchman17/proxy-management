import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarClock,
  UserX,
  ClipboardCheck,
  History,
  RotateCcw,
  CalendarDays,
  Menu,
  X,
  Cloud,
  HardDrive,
  GraduationCap,
  LogOut,
  BarChart3,
} from 'lucide-react';
import { todayLocalISO, DAY_FROM_DATE } from '../utils/format.js';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, desc: 'Daily overview & teacher loads' },
  { id: 'teachers', label: 'Teachers', icon: Users, desc: 'Emp IDs, positions & proxy counts' },
  { id: 'routines', label: 'Routines', icon: CalendarClock, desc: 'NDMSC & JIDSC class schedules' },
  { id: 'absences', label: 'Absences', icon: UserX, desc: 'Mark absent teachers & generate proxies' },
  { id: 'summary', label: 'Summary', icon: BarChart3, desc: 'Per-teacher proxy totals & absence types' },
  { id: 'assignments', label: 'Assignments', icon: ClipboardCheck, desc: 'Review, approve & save proxies' },
  { id: 'history', label: 'History', icon: History, desc: 'All proxy assignments across dates' },
];

export default function Layout({
  active,
  onNavigate,
  date,
  onDateChange,
  onReset,
  onSignOut,
  health,
  stagedCount = 0,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const currentNav = NAV.find((n) => n.id === active) || NAV[0];
  const isFirestore = health?.storageMode === 'firestore';
  const dayName = DAY_FROM_DATE(date);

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
                ? 'bg-blue-600/15 text-blue-300 ring-1 ring-inset ring-blue-500/30'
                : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-3">
              <Icon className={`h-4 w-4 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
              {item.label}
            </span>
            {item.id === 'assignments' && stagedCount > 0 && (
              <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                {stagedCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#0f172a]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-slate-800 bg-slate-900/95 md:flex">
        <div className="flex h-16 items-center gap-3 border-b border-slate-800 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-glow">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-100">Proxy Management</p>
            <p className="text-[11px] text-slate-500">Smart school cover planner</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          {renderNavButtons()}
        </div>
        <div className="border-t border-slate-800 p-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-200">
              {isFirestore ? <Cloud className="h-3.5 w-3.5 text-blue-400" /> : <HardDrive className="h-3.5 w-3.5 text-slate-400" />}
              {isFirestore ? 'Firebase Firestore' : 'Local Browser Storage'}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {isFirestore
                ? 'Synced to the cloud. All devices share the same data.'
                : 'Saved in this browser. Configure Firebase to sync.'}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-[11px]">
              <span className={`h-1.5 w-1.5 rounded-full ${health === null ? 'bg-slate-500' : health?.ok ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span className="text-slate-400">
                {health === null ? 'Checking connection…' : health?.ok ? 'Connected' : (health?.error || 'Connection issue')}
              </span>
            </div>
          </div>
        </div>
      </aside>

      <div className="md:pl-60">
        {/* Header — exact h-16 so sticky sub-bars at top-16 always sit flush below it */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-4 backdrop-blur sm:px-6">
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
              <p className="hidden truncate text-xs text-slate-400 sm:block">{currentNav.desc}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5">
              <CalendarDays className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && onDateChange(e.target.value)}
                className="w-[7.5rem] bg-transparent text-xs font-medium text-slate-100 focus:outline-none sm:w-[8.5rem] sm:text-sm"
                aria-label="Working date"
              />
              {dayName && <span className="hidden text-xs font-medium text-blue-300 lg:inline">{dayName.slice(0, 3)}</span>}
            </div>
            <button
              type="button"
              className="btn-secondary hidden !px-2.5 !py-1.5 text-xs sm:inline-flex"
              onClick={() => onDateChange(todayLocalISO())}
            >
              Today
            </button>
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-[11px] font-medium text-slate-300 xl:inline-flex">
              {isFirestore ? <Cloud className="h-3 w-3 text-blue-400" /> : <HardDrive className="h-3 w-3 text-slate-400" />}
              {isFirestore ? 'Firestore' : 'Local'}
            </span>
            <button
              type="button"
              onClick={onReset}
              className="icon-btn"
              title={isFirestore ? 'Reset Firestore to workbook seed (deletes saved records)' : 'Reset local data to workbook seed'}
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
            <div className="absolute inset-x-0 top-16 z-40 border-b border-slate-700 bg-slate-900 p-3 shadow-2xl md:hidden">
              {renderNavButtons()}
              <div className="mt-2 flex items-center justify-between px-3 pt-2 text-xs text-slate-400">
                <span>{isFirestore ? 'Cloud sync (Firestore)' : 'Local browser storage'}</span>
                <button type="button" className="font-semibold text-blue-400" onClick={() => { onDateChange(todayLocalISO()); setMobileOpen(false); }}>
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
