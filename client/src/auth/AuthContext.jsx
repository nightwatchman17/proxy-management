import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../firebase.js';

const AuthContext = createContext(null);

// Hardcoded test credentials (used as fallback when Firebase Auth is not configured).
const TEST_USERNAME = 'Dream';
const TEST_PASSWORD = '321321';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth) {
      // Fallback: check sessionStorage for a previous local login.
      try {
        if (sessionStorage.getItem('localAuth') === '1') {
          setUser({ displayName: TEST_USERNAME, email: 'dream@example.com', uid: 'local' });
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      }
      setLoading(false);
      return undefined;
    }
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return unsub;
  }, []);

  const signIn = async (username, password) => {
    const trimmed = String(username || '').trim();
    if (!auth) {
      // Fallback local auth.
      if (trimmed.toLowerCase() === TEST_USERNAME.toLowerCase() && password === TEST_PASSWORD) {
        try { sessionStorage.setItem('localAuth', '1'); } catch { /* ignore */ }
        const u = { displayName: TEST_USERNAME, email: 'dream@example.com', uid: 'local' };
        setUser(u);
        return u;
      }
      throw new Error('Invalid username or password.');
    }
    const email = trimmed.includes('@') ? trimmed : `${trimmed.toLowerCase()}@example.com`;
    return signInWithEmailAndPassword(auth, email, password);
  };

  const signOut = async () => {
    if (auth) {
      await firebaseSignOut(auth);
    } else {
      try { sessionStorage.removeItem('localAuth'); } catch { /* ignore */ }
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut, isAuthenticated: Boolean(user) }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
