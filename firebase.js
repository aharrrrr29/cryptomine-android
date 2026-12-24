import { getToken } from
"https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js";

import { initializeApp } from
"https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import { getAuth } from
"https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import { getFirestore } from
"https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider
} from
"https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js";

const firebaseConfig = {
  apiKey: "AIzaSyDDSAPF3qsKLRAofnl0ACrNplG13sETAN4",
  authDomain: "cryptomine-app.firebaseapp.com",
  projectId: "cryptomine-app",
  storageBucket: "cryptomine-app.firebasestorage.app",
  messagingSenderId: "670861784159",
  appId: "1:670861784159:web:c980d1d7f56aac169b97ea",
};

// Inisialisasi Firebase
const app = initializeApp(firebaseConfig);

// GANTI dengan Site Key reCAPTCHA Enterprise milikmu
const RECAPTCHA_SITE_KEY = "6LfSqU8uAAAAAODqvJW_eADXBtso8Sat_fNzrXbl";

// Inisialisasi App Check sebelum layanan Firebase digunakan
export const appCheck = initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(
    RECAPTCHA_SITE_KEY
  ),
  isTokenAutoRefreshEnabled: true
});

// Inisialisasi layanan Firebase
export const auth = getAuth(app);
export const db = getFirestore(app);


// Pemeriksaan sementara App Check
getToken(appCheck, false)
  .then((result) => {
    console.log("APPCHECK TOKEN BERHASIL");
    console.log("Token tersedia:", !!result.token);
  })
  .catch((error) => {
    console.error("APPCHECK GAGAL:", error);
  });
