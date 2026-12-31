import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Firebase is considered configured when the three required identifiers are present.
const configured =
  Boolean(firebaseConfig.apiKey) &&
  Boolean(firebaseConfig.projectId) &&
  Boolean(firebaseConfig.appId);

let app;
let db;

if (configured) {
  try {
    app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    console.log('[Firebase] Initialized Firestore for project:', firebaseConfig.projectId);
  } catch (err) {
    console.error('[Firebase] Failed to initialize:', err.message);
    app = null;
    db = null;
  }
} else {
  console.log('[Firebase] Not configured — falling back to localStorage.');
  console.log('[Firebase] Env present:', {
    apiKey: Boolean(firebaseConfig.apiKey),
    projectId: Boolean(firebaseConfig.projectId),
    appId: Boolean(firebaseConfig.appId),
  });
  app = null;
  db = null;
}

export { db, firebaseConfig };
export const isFirebaseConfigured = () => configured && db !== null;
export default app;
