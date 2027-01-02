import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth } from '../firebase.js';
import {
  DEVELOPER_EMAIL,
  VIEWER_EMAIL,
  ROLES,
  canWriteWithRole,
  roleForEmail,
  setSessionRole,
} from './roles.js';

const AuthContext = createContext(null);

// Hardcoded test credentials used ONLY when Firebase Auth is not configured (local offline mode).
const TEST_PASSWORD = '321321';

function makeLocalUser(kind) {
  if (kind === ROLES.VIEWER) {
    return { displayName: 'normal', email: VIEWER_EMAIL, uid: 'local-viewer', isLocal: true };
  }
  return { displayName: 'Dream', email: DEVELOPER_EMAIL, uid: 'local', isLocal: true };
}

function applyUserState(u, setUser, setRole) {
  const nextRole = u ? roleForEmail(u.email) : ROLES.VIEWER;
  setSessionRole(nextRole);
  setRole(nextRole);
  setUser(u);
  return nextRole;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(ROLES.VIEWER);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth) {
      // Fallback: check sessionStorage for a previous local login.
      try {
        const saved = sessionStorage.getItem('localAuth');
        if (saved === '1' || saved === 'developer') {
          applyUserState(makeLocalUser(ROLES.DEVELOPER), setUser, setRole);
        } else if (saved === 'viewer') {
          applyUserState(makeLocalUser(ROLES.VIEWER), setUser, setRole);
        } else {
          applyUserState(null, setUser, setRole);
        }
      } catch {
        applyUserState(null, setUser, setRole);
      }
      setLoading(false);
      return undefined;
    }
    const unsub = onAuthStateChanged(auth, (u) => {
      applyUserState(u || null, setUser, setRole);
      setLoading(false);
    });
    return unsub;
  }, []);

  const signIn = async (username, password) => {
    const trimmed = String(username || '').trim();
    if (!auth) {
      // Fallback local auth (offline development only — Firebase enforces roles in production).
      const key = trimmed.toLowerCase();
      const isDream = key === 'dream' || key === DEVELOPER_EMAIL;
      const isNormal = key === 'normal' || key === VIEWER_EMAIL;
      if (password === TEST_PASSWORD && (isDream || isNormal)) {
        const kind = isDream ? ROLES.DEVELOPER : ROLES.VIEWER;
        const u = makeLocalUser(kind);
        try { sessionStorage.setItem('localAuth', isDream ? '1' : 'viewer'); } catch { /* ignore */ }
        applyUserState(u, setUser, setRole);
        return u;
      }
      const err = new Error('Invalid username or password.');
      throw err;
    }
    const email = trimmed.includes('@') ? trimmed.toLowerCase() : `${trimmed.toLowerCase()}@example.com`;
    const cred = await signInWithEmailAndPassword(auth, email, password);
    if (cred?.user) {
      setSessionRole(roleForEmail(cred.user.email));
    }
    return cred;
  };

  const signOut = async () => {
    if (auth) {
      await firebaseSignOut(auth);
    } else {
      try { sessionStorage.removeItem('localAuth'); } catch { /* ignore */ }
    }
    applyUserState(null, setUser, setRole);
  };

  const canEdit = canWriteWithRole(role);

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        canEdit,
        isDeveloper: canEdit,
        isViewer: !canEdit,
        loading,
        signIn,
        signOut,
        isAuthenticated: Boolean(user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
