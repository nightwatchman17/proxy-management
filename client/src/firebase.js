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

const hasValue = (v) => v && !String(v).includes('your-') && !String(v).includes('your-project-id');

const configured =
  hasValue(firebaseConfig.apiKey) &&
  hasValue(firebaseConfig.projectId) &&
  hasValue(firebaseConfig.appId);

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
  console.log('[Firebase] Not configured — falling back to localStorage. Set VITE_FIREBASE_* env vars and restart dev server.');
  app = null;
  db = null;
}

export { db };
export const isFirebaseConfigured = () => configured && db !== null;
export default app;
