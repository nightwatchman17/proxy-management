import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, Users, CalendarDays, UserMinus, ClipboardList, History, School, RotateCcw,
} from 'lucide-react';
import { repository } from '../repositories/index.js';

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
  const [storageMode, setStorageMode] = useState('checking…');

  useEffect(() => {
    repository.health().then((h) => setStorageMode(h.storageMode || 'localStorage')).catch(() => setStorageMode('localStorage'));
  }, []);

  return (
    <div className="min-h-screen text-slate-200 lg:flex">
      <aside className="relative flex w-full shrink-0 flex-col overflow-hidden border-r border-slate-800 bg-slate-900 text-slate-300 lg:min-h-screen lg:w-72">
        <div className="relative flex items-center gap-3 border-b border-slate-800/50 px-6 py-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/10">
            <School size={20} className="text-blue-400" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold leading-tight text-white">Proxy Manager</div>
            <div className="mt-0.5 text-xs text-slate-500">JIDSC · NDMSC</div>
          </div>
        </div>

        <div className="relative px-6 pb-2 pt-6 text-xs font-semibold uppercase tracking-wider text-slate-500">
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
                className={`flex items-center gap-3 whitespace-nowrap rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600/10 text-white border border-blue-500/20'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon size={18} className={isActive ? 'text-blue-400' : 'text-slate-500'} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="relative mt-auto hidden items-center gap-2 border-t border-slate-800/50 px-6 py-5 text-xs text-slate-500 lg:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
          Storage: {storageMode}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-slate-800/50 bg-slate-900/90 px-6 py-4 backdrop-blur-sm lg:px-8">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-center gap-4">
              <div className="hidden h-11 w-1 bg-blue-600 sm:block" />
              <div>
                <h1 className="text-xl font-semibold text-white">{activeLabel}</h1>
                <p className="mt-1 text-xs text-slate-500">Teacher Proxy Management System</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="text-xs font-medium text-slate-500">Selected date</label>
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
