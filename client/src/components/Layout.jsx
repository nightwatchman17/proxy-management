import React from 'react';
import {
  LayoutDashboard, Users, CalendarDays, UserMinus, ClipboardList, History, School, RotateCcw,
} from 'lucide-react';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'teachers', label: 'Teachers', icon: Users },
  { id: 'routines', label: 'Routine', icon: CalendarDays },
  { id: 'absences', label: 'Daily Absence', icon: UserMinus },
  { id: 'assignments', label: 'Assignments', icon: ClipboardList },
  { id: 'history', label: 'History', icon: History },
];

export default function Layout({ active, onNavigate, date, onDateChange, onReset, children }) {
  const today = new Date().toISOString().slice(0, 10);
  const activeLabel = NAV.find((n) => n.id === active)?.label || 'Dashboard';

  return (
    <div className="min-h-screen text-slate-100 lg:flex">
      <aside className="relative flex w-full shrink-0 flex-col overflow-hidden border-r border-brand-400/10 bg-gradient-to-b from-[#0a1a16] via-[#0d211c] to-[#081412] text-slate-200 shadow-panel lg:min-h-screen lg:w-72">
        <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 right-0 h-56 w-56 rounded-full bg-brand-400/10 blur-3xl" />
        <div className="relative flex items-center gap-3 border-b border-brand-400/15 px-6 py-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 shadow-glow ring-1 ring-brand-300/30">
            <School size={22} className="text-white" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold leading-tight text-white">Proxy Manager</div>
            <div className="mt-0.5 text-sm text-brand-300/70">JIDSC · NDMSC</div>
          </div>
        </div>

        <div className="relative px-6 pb-2 pt-6 text-sm font-semibold uppercase tracking-[0.18em] text-brand-400/60">
          Workspace
        </div>
        <nav className="relative flex gap-1 overflow-x-auto px-3 pb-4 lg:flex-col">
          {NAV.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`flex items-center gap-3 whitespace-nowrap rounded-xl px-4 py-3 text-base font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-gradient-to-r from-brand-600 to-brand-700 text-white shadow-glow ring-1 ring-brand-400/30'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon size={19} className={isActive ? 'text-brand-200' : 'text-slate-400'} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="relative mt-auto hidden items-center gap-2 border-t border-brand-400/10 px-6 py-5 text-sm text-slate-400 lg:flex">
          <span className="h-2 w-2 rounded-full bg-brand-400 shadow-[0_0_10px_rgba(52,211,163,0.8)]" />
          Local-first · no server required
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-brand-400/15 bg-[#0c1a17]/90 px-6 py-5 shadow-lg shadow-black/20 backdrop-blur-md lg:px-8">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-400/40 to-transparent" />
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-center gap-4">
              <div className="hidden h-12 w-1.5 rounded-full bg-gradient-to-b from-brand-400 to-brand-700 shadow-[0_0_18px_rgba(52,211,163,0.45)] sm:block" />
              <div>
                <h1 className="text-2xl font-semibold text-white">{activeLabel}</h1>
                <p className="mt-1 text-sm text-slate-400">Smart Teacher Proxy Management System</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="pill-dark hidden sm:inline-flex">
                <span className="h-2 w-2 rounded-full bg-brand-400 shadow-[0_0_8px_rgba(52,211,163,0.9)]" /> Local data
              </span>
              <label className="text-sm font-medium text-slate-400">Selected date</label>
              <input
                type="date"
                className="input w-auto min-w-[11rem]"
                value={date}
                onChange={(e) => onDateChange(e.target.value)}
              />
              <button className="btn-secondary" onClick={() => onDateChange(today)} title="Jump to today">
                Today
              </button>
              {onReset && (
                <button className="btn-secondary" onClick={onReset} title="Reset local data">
                  <RotateCcw size={16} /> <span className="hidden sm:inline">Reset</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1500px] px-6 py-7 lg:px-8 lg:py-9">{children}</div>
      </main>
    </div>
  );
}
