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
  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 bg-slate-900 text-slate-200 lg:min-h-screen">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800">
          <div className="h-9 w-9 rounded-lg bg-brand-600 flex items-center justify-center">
            <School size={20} className="text-white" />
          </div>
          <div>
            <div className="font-semibold text-white leading-tight">Proxy Manager</div>
            <div className="text-[11px] text-slate-400">JIDSC · NDMSC</div>
          </div>
        </div>
        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active === item.id ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="hidden lg:flex items-center gap-2 px-5 py-4 mt-auto text-xs text-slate-500 border-t border-slate-800">
          <RotateCcw size={15} /> Local-first · no server required
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              {NAV.find((n) => n.id === active)?.label || 'Dashboard'}
            </h1>
            <p className="text-xs text-slate-500">Smart Teacher Proxy Management System</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-500">Selected date</label>
            <input type="date" className="input w-auto" value={date} onChange={(e) => onDateChange(e.target.value)} />
            <button className="btn-secondary" onClick={() => onDateChange(today)} title="Jump to today">Today</button>
            {onReset && (
              <button className="btn-secondary" onClick={onReset} title="Reset local data">
                <RotateCcw size={14} /> <span className="hidden sm:inline">Reset</span>
              </button>
            )}
          </div>
        </header>
        <div className="p-6 max-w-[1400px] mx-auto">{children}</div>
      </main>
    </div>
  );
}
