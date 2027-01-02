import React, { useState } from 'react';
import { GraduationCap, LogIn, AlertCircle } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';

export default function Login() {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Enter both username and password.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await signIn(username.trim(), password);
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError('Invalid username or password.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many attempts. Try again later.');
      } else if (code === 'auth/network-request-failed') {
        setError('Network error. Check your connection.');
      } else {
        setError(err?.message || 'Login failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* Soft decorative gradient accents */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[42rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#b98a52]/30 via-[#e8d3b3]/45 to-[#8c6238]/25 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="rounded-2xl border border-[#d3c0a4] bg-gradient-to-b from-[#fdf9f2] to-[#f7efe2] p-8 shadow-card">
          <div className="mb-7 flex flex-col items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7b512b] to-[#4b2f18] text-[#fdf8f0] shadow-glow">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div className="text-center">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Proxy Management</h1>
              <p className="mt-1 text-sm text-slate-500">Sign in to manage your school cover plan</p>
            </div>
          </div>

          {error && (
            <div className="alert-error mb-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="login-username">Username</label>
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                autoComplete="username"
                className="input"
                disabled={submitting}
              />
            </div>
            <div>
              <label className="label" htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                className="input"
                disabled={submitting}
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full justify-center !py-3"
            >
              {submitting ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
        <p className="mt-5 text-center text-xs font-semibold text-slate-700">
          Smart Teacher Proxy Management System
        </p>
      </div>
    </div>
  );
}
