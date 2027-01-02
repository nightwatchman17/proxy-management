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
  CalendarDays,
  ShieldCheck,
  Eye,
} from 'lucide-react';
import { todayLocalISO, formatDateLabel } from '../utils/format.js';
import { useAuth } from '../auth/AuthContext.jsx';
import DatePicker from './DatePicker.jsx';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, desc: "Today's summary and quick actions" },
  { id: 'teachers', label: 'Teachers', icon: Users, desc: 'Teacher list, details, and proxy totals' },
  { id: 'routines', label: 'Routines', icon: CalendarClock, desc: 'Weekly class routines' },
  { id: 'absences', label: 'Absences', icon: UserX, desc: 'Mark absent teachers and generate proxies' },
  { id: 'summary', label: 'Summary', icon: BarChart3, desc: 'Teacher-wise proxy and absence summary' },
  { id: 'assignments', label: 'Assignments', icon: ClipboardCheck, desc: 'Review, approve, and save proxy assignments' },
  { id: 'history', label: 'History', icon: History, desc: 'Saved proxy assignment records' },
];

const HEADER_ICON_BTN =
  'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#6e4f33]/60 bg-[#4a3220] text-[#f5e9d5] shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-colors hover:bg-[#5d3f28] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d8a868]';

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
  const { canEdit, user } = useAuth();
  const currentNav = NAV.find((n) => n.id === active) || NAV[0];

  const go = (id) => {
    setMobileOpen(false);
    onNavigate(id);
  };

  const renderNavButtons = (extraClass = '') => (
    <nav className={`space-y-1.5 ${extraClass}`} aria-label="Main navigation">
      {NAV.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => go(item.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`group flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm transition-all ${
              isActive
                ? 'bg-gradient-to-r from-[#f6ead6] to-[#ead6b8] font-bold text-[#2b1a0d] shadow-[0_4px_14px_-4px_rgba(0,0,0,0.45)]'
                : 'font-medium text-[#e2d3bf] hover:bg-[#4a3220] hover:text-[#fff8ec]'
            }`}
          >
            <span className="flex items-center gap-3">
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#5e3c1f]' : 'text-[#cdb79d] group-hover:text-[#f6ead6]'}`} />
              {item.label}
            </span>
            {item.id === 'assignments' && stagedCount > 0 && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold leading-none ${isActive ? 'bg-[#5e3c1f] text-white' : 'bg-[#c99a5b] text-[#23150a]'}`}>
                {stagedCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar — deep espresso/walnut */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-[#1e120a] bg-gradient-to-b from-[#3a2617] via-[#321f13] to-[#28180e] shadow-[4px_0_24px_-16px_rgba(28,17,8,0.5)] md:flex">
        <div className="flex h-16 items-center gap-3 border-b border-[#5d3f28]/50 px-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#d6ab72] to-[#a5763d] text-[#23150a] shadow-[0_4px_12px_-4px_rgba(0,0,0,0.5)] ring-1 ring-[#e8c993]/30">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-[#fbf5eb]">Proxy Management</p>
            <p className="truncate text-xs font-medium text-[#d6c2a8]">School cover planner</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-[#bfa586]">Workspace</p>
          {renderNavButtons()}
        </div>

        <div className="space-y-2.5 border-t border-[#5d3f28]/50 p-4">
          <div className="rounded-xl border border-[#6e4f33]/50 bg-[#422c1b] px-3.5 py-2.5">
            <p className="text-xs font-semibold text-[#d6c2a8]">Signed in as</p>
            <p className="mt-0.5 truncate text-xs font-bold text-[#fbf5eb]" title={user?.email || ''}>{user?.email || '—'}</p>
            <p className="mt-0.5 text-xs font-semibold text-[#f3cf93]">
              {canEdit ? 'Developer · Full access' : 'Viewer · Read-only'}
            </p>
          </div>
          <div className="rounded-xl border border-[#6e4f33]/50 bg-[#422c1b] p-3.5 shadow-inner">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#d6c2a8]">
              <CalendarDays className="h-3.5 w-3.5 text-[#d8a868]" />
              Selected date
            </div>
            <p className="mt-1 text-sm font-semibold text-[#fbf5eb]">{formatDateLabel(date)}</p>
          </div>
        </div>
      </aside>

      <div className="md:pl-60">
        {/* Header — deep walnut gradient, exact h-16 so sticky sub-bars at top-16 stay flush */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#1e120a] bg-gradient-to-r from-[#3a2617] via-[#332014] to-[#3f2a1a] px-4 shadow-[0_4px_18px_-12px_rgba(28,17,8,0.55)] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className={`${HEADER_ICON_BTN} md:hidden`}
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-[#fbf5eb] sm:text-lg">{currentNav.label}</h1>
              <p className="hidden truncate text-xs text-[#d6c2a8] sm:block">{currentNav.desc}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold sm:inline-flex ${
                canEdit
                  ? 'border-[#d8a868]/60 bg-[#5a3d23] text-[#f8dcae]'
                  : 'border-[#9c7a54] bg-[#4a3220] text-[#f5e9d5]'
              }`}
              title={canEdit ? 'Developer account — full access' : 'Viewer account — read-only (date changes are for viewing only)'}
            >
              {canEdit ? <ShieldCheck className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {canEdit ? 'Developer' : 'Viewer'}
            </span>
            <DatePicker date={date} onChange={onDateChange} />
            {canEdit && (
              <button
                type="button"
                onClick={onReset}
                className={HEADER_ICON_BTN}
                title="Reset data to the original workbook"
                aria-label="Reset data"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className={HEADER_ICON_BTN}
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Mobile navigation drawer — deep walnut matching sidebar */}
          {mobileOpen && (
            <div className="absolute inset-x-0 top-16 z-40 rounded-b-xl border-b border-[#5d3f28] bg-[#321f13] p-3 shadow-2xl md:hidden">
              {renderNavButtons()}
              <div className="mt-2 space-y-1.5 border-t border-[#5d3f28]/60 px-3 pt-3 text-xs text-[#d6c2a8]">
                <p className="font-semibold text-[#f3cf93]">{canEdit ? 'Developer · Full access' : 'Viewer · Read-only (local date & filters)'}</p>
                <div className="flex items-center justify-between">
                  <span>Selected: <strong className="text-[#fbf5eb]">{formatDateLabel(date)}</strong></span>
                  <button type="button" className="font-semibold text-[#e8be82] hover:text-[#f5d5a7]" onClick={() => { onDateChange(todayLocalISO()); setMobileOpen(false); }}>
                    Jump to today
                  </button>
                </div>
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
