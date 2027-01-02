import React, { useRef, useState } from 'react';
import { GraduationCap, LogIn, AlertCircle, ShieldCheck, Eye, Check, ChevronRight } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';
import { LOGIN_ACCOUNTS } from '../auth/roles.js';

const ACCOUNT_ICONS = {
  dream: ShieldCheck,
  normal: Eye,
};

export default function Login() {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const passwordRef = useRef(null);

  const selectedAccount = LOGIN_ACCOUNTS.find((a) => a.username === username || a.email === username) || null;

  const selectAccount = (account) => {
    if (submitting) return;
    const switching = username !== account.username;
    setUsername(account.username);
    if (switching) setPassword('');
    setError('');
    setTimeout(() => passwordRef.current?.focus(), 0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedAccount) {
      setError('Please select a user above (dream or normal) first.');
      return;
    }
    if (!password) {
      setError(`Enter the password for ${selectedAccount.email}.`);
      passwordRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await signIn(selectedAccount.email, password);
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError('Invalid password for the selected user.');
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
          <div className="mb-6 flex flex-col items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7b512b] to-[#4b2f18] text-[#fdf8f0] shadow-glow">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div className="text-center">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Proxy Management</h1>
              <p className="mt-1 text-sm text-slate-600">Select your user, then enter the password</p>
            </div>
          </div>

          {error && (
            <div className="alert-error mb-4" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <span className="label" id="login-user-label">1. Choose user</span>
              <div className="space-y-2.5" role="radiogroup" aria-labelledby="login-user-label">
                {LOGIN_ACCOUNTS.map((account) => {
                  const Icon = ACCOUNT_ICONS[account.username] || ShieldCheck;
                  const selected = selectedAccount?.username === account.username;
                  return (
                    <button
                      key={account.username}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      id={`login-user-${account.username}`}
                      onClick={() => selectAccount(account)}
                      disabled={submitting}
                      className={`group flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        selected
                          ? 'border-blue-700 bg-blue-50 ring-2 ring-blue-600/20 shadow-sm'
                          : 'border-slate-300 bg-[#fffdf8] hover:border-blue-400 hover:bg-blue-50/40'
                      }`}
                    >
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${
                        selected ? 'bg-blue-700 text-white ring-blue-700' : 'bg-slate-100 text-slate-700 ring-slate-200'
                      }`}>
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{account.username}</span>
                          <span className={`badge ${
                            account.role === 'developer'
                              ? 'bg-blue-100 text-blue-900 ring-1 ring-inset ring-blue-200'
                              : 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-300'
                          }`}>
                            {account.roleLabel} · {account.accessLabel}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs font-medium text-slate-700">{account.email}</span>
                        <span className="mt-0.5 block text-xs text-slate-600">{account.description}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          selected ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-400 bg-white'
                        }`}
                      >
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="label !mb-0" htmlFor="login-password">2. Enter password</label>
                {selectedAccount && (
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-700">
                    {selectedAccount.username} <ChevronRight className="h-3 w-3" />
                  </span>
                )}
              </div>
              <input
                ref={passwordRef}
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={selectedAccount ? `Password for ${selectedAccount.username}` : 'Select a user above first'}
                autoComplete="current-password"
                className="input mt-1.5 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                disabled={!selectedAccount || submitting}
              />
              <p className="mt-1.5 text-xs text-slate-600">
                {selectedAccount
                  ? `Signing in as ${selectedAccount.email} (${selectedAccount.roleLabel}).`
                  : 'Password entry unlocks after you select dream or normal.'}
              </p>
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
              {submitting ? 'Signing in…' : selectedAccount ? `Sign in as ${selectedAccount.username}` : 'Sign in'}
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
