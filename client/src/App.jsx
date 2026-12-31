import React, { useCallback, useEffect, useState } from 'react';
import Layout from './components/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Teachers from './pages/Teachers.jsx';
import Routines from './pages/Routines.jsx';
import Absences from './pages/Absences.jsx';
import Assignments from './pages/Assignments.jsx';
import History from './pages/History.jsx';
import { repository } from './repositories/index.js';
import { todayLocalISO } from './utils/format.js';

export default function App() {
  const [view, setView] = useState('dashboard');
  const [date, setDate] = useState(() => todayLocalISO());
  const [health, setHealth] = useState(null);
  const [stagedByDate, setStagedByDate] = useState({});

  useEffect(() => {
    repository.health()
      .then(setHealth)
      .catch((e) => setHealth({ ok: false, storageMode: 'localStorage', error: e.message }));
  }, []);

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

  const handlePlanGenerated = useCallback((targetDate, plan) => {
    const rows = (plan?.assignments || []).map((r, idx) => ({
      ...r,
      id: String(r.id || '').startsWith('plan_') ? r.id : `plan_${Date.now().toString(36)}_${idx}`,
      status: r.proxyTeacherId ? (r.status === 'APPROVED' ? 'APPROVED' : 'ASSIGNED') : 'UNASSIGNED',
    }));
    setStagedByDate((prev) => ({ ...prev, [targetDate]: rows }));
  }, []);

  const stagedCount = stagedByDate[date]?.length || 0;

  return (
    <Layout
      active={view}
      onNavigate={setView}
      date={date}
      onDateChange={setDate}
      onReset={resetData}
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
