import React, { useEffect, useState } from 'react';
import Layout from './components/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Teachers from './pages/Teachers.jsx';
import Routines from './pages/Routines.jsx';
import Absences from './pages/Absences.jsx';
import Assignments from './pages/Assignments.jsx';
import History from './pages/History.jsx';
import { repository } from './repositories/index.js';

export default function App() {
  const [view, setView] = useState('dashboard');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [health, setHealth] = useState(null);

  useEffect(() => {
    repository.health().then(setHealth);
  }, []);

  const resetData = async () => {
    if (!window.confirm('Reset all local data back to the imported Excel seed? This deletes your saved changes.')) return;
    await repository.reset();
    window.location.reload();
  };

  return (
    <Layout
      active={view}
      onNavigate={setView}
      date={date}
      onDateChange={setDate}
      onReset={resetData}
    >
      <div className={`mb-4 text-xs ${health?.ok ? 'text-emerald-600' : 'text-slate-500'}`}>
        ● Offline-ready · data saved in this browser (localStorage)
      </div>
      {view === 'dashboard' && <Dashboard date={date} onNavigate={setView} />}
      {view === 'teachers' && <Teachers />}
      {view === 'routines' && <Routines />}
      {view === 'absences' && <Absences date={date} onDone={() => setView('assignments')} />}
      {view === 'assignments' && <Assignments date={date} />}
      {view === 'history' && <History date={date} />}
    </Layout>
  );
}
