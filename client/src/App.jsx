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
import { todayLocalISO } from './utils/format.js';

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}

function AppShell() {
  const { user, loading, signOut } = useAuth();
  const [view, setView] = useState('dashboard');
  const [date, setDate] = useState(() => todayLocalISO());
  const [health, setHealth] = useState(null);
  const [stagedByDate, setStagedByDate] = useState({});

  useEffect(() => {
    if (!user) return;
    repository.health()
      .then(setHealth)
      .catch((e) => setHealth({ ok: false, storageMode: 'localStorage', error: e.message }));
  }, [user]);

  const resetData = async () => {
    const isFirestore = health?.storageMode === 'firestore';
    const msg = isFirestore
      ? 'Reset Firestore to the Excel workbook seed?\n\nThis deletes ALL saved absences, assignments, and custom teacher/routine edits in Firebase, then re-imports the 99 teachers and routines. Continue?'
      : 'Reset local browser data to the Excel workbook seed?\n\nThis clears local absences, assignments, and edits, then re-imports the 99 teachers and routines. Continue?';
    if (!window.confirm(msg)) return;
    try {
      await repository.reset();
      setStagedByDate({});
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

  const stagedCount = stagedByDate[date]?.length || 0;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0f172a]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-blue-500" />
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
      onDateChange={setDate}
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
