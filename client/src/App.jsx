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
      <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-sm font-medium text-emerald-700 shadow-sm">
        <span className={`h-2.5 w-2.5 rounded-full ${health?.ok ? 'bg-emerald-500' : 'bg-slate-400'}`} />
        Offline-ready · data saved in this browser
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
