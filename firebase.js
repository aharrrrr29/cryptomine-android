import { getApp, getApps, initializeApp } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  browserLocalPersistence,
  getAuth,
  initializeAuth
} from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import { getFirestore } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDDSAPF3qsKLRAofnl0ACrNplG13sETAN4",
  authDomain: "cryptomine-app.firebaseapp.com",
  projectId: "cryptomine-app",
  storageBucket: "cryptomine-app.firebasestorage.app",
  messagingSenderId: "670861784159",
  appId: "1:670861784159:web:c980d1d7f56aac169b97ea"
};

function createFirebaseApp(config) {
  const requiredKeys = ["apiKey", "authDomain", "projectId", "appId"];
  const missing = requiredKeys.filter((key) => !config[key]);

  if (missing.length > 0) {
    throw new Error(
      `Konfigurasi Firebase tidak lengkap. Field kosong: ${missing.join(", ")}`
    );
  }

  return getApps().length > 0 ? getApp() : initializeApp(config);
}

function createAuthInstance(appInstance) {
  try {
    return initializeAuth(appInstance, {
      persistence: browserLocalPersistence
    });
  } catch {
    return getAuth(appInstance);
  }
}

export const app = createFirebaseApp(firebaseConfig);
export const auth = createAuthInstance(app);
export const db = getFirestore(app);
