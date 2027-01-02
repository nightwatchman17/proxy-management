import React, { useCallback, useEffect, useState } from 'react';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Teachers from './pages/Teachers.jsx';
import Routines from './pages/Routines.jsx';
import Absences from './pages/Absences.jsx';
import Summary from './pages/Summary.jsx';
import Assignments from './pages/Assignments.jsx';
import History from './pages/History.jsx';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import { repository } from './repositories/index.js';
import { todayLocalISO, isValidDateString } from './utils/format.js';

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

function AppShell() {
  const { user, loading, signOut, canEdit } = useAuth();
  const [view, setView] = useState('dashboard');
  const [date, setDate] = useState(() => todayLocalISO());
  const [health, setHealth] = useState(null);
  const [stagedByDate, setStagedByDate] = useState({});

  // Never carry unsaved staged proxy drafts across accounts or sign-outs.
  useEffect(() => {
    setStagedByDate({});
  }, [user?.uid]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    repository.health()
      .then(setHealth)
      .catch((e) => setHealth({ ok: false, storageMode: 'localStorage', error: e.message }));
    repository.settings?.getCurrentDate?.()
      .then((d) => { if (!cancelled && isValidDateString(d)) setDate(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user]);

  const resetData = async () => {
    if (!canEdit) return;
    const msg = 'Reset all data to the original Excel workbook?\n\nThis will remove saved absences, proxy assignments, and any teacher/routine changes, then restore the original 99 teachers and routines.';
    if (!window.confirm(msg)) return;
    try {
      await repository.reset();
      await repository.settings?.setCurrentDate?.(todayLocalISO())?.catch?.(() => {});
      setStagedByDate({});
      setDate(todayLocalISO());
      window.location.reload();
    } catch (err) {
      window.alert(`Reset failed: ${err.message}`);
    }
  };

  const handleSignOut = async () => {
    await signOut();
  };

  const handlePlanGenerated = useCallback((targetDate, plan) => {
    const rows = (plan?.assignments || []).map((r, idx) => ({
      ...r,
      id: String(r.id || '').startsWith('plan_') ? r.id : `plan_${Date.now().toString(36)}_${idx}`,
      status: r.proxyTeacherId ? (r.status === 'APPROVED' ? 'APPROVED' : 'ASSIGNED') : 'UNASSIGNED',
    }));
    setStagedByDate((prev) => ({ ...prev, [targetDate]: rows }));
  }, []);

  const persistDate = useCallback((next) => {
    try {
      repository.settings?.setCurrentDate?.(next)?.catch?.(() => {});
    } catch { /* ignore */ }
  }, []);

  const handleDateChange = useCallback((next) => {
    if (!isValidDateString(next)) return;
    setDate(next);
    // Viewers may browse any date locally, but only the developer changes the shared date.
    if (canEdit) persistDate(next);
  }, [canEdit, persistDate]);

  const stagedCount = stagedByDate[date]?.length || 0;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  return (
    <Layout
      active={view}
      onNavigate={setView}
      date={date}
      onDateChange={handleDateChange}
      onReset={resetData}
      onSignOut={handleSignOut}
      health={health}
      stagedCount={stagedCount}
    >
      {view === 'dashboard' && <Dashboard date={date} onNavigate={setView} />}
      {view === 'teachers' && <Teachers date={date} />}
      {view === 'routines' && <Routines />}
      {view === 'absences' && (
        <Absences
          date={date}
          onDone={() => setView('assignments')}
          onPlanGenerated={handlePlanGenerated}
        />
      )}
      {view === 'summary' && <Summary date={date} />}
      {view === 'assignments' && (
        <Assignments
          date={date}
          onNavigate={setView}
          stagedByDate={stagedByDate}
          setStagedByDate={setStagedByDate}
        />
      )}
      {view === 'history' && <History date={date} />}
    </Layout>
  );
}
