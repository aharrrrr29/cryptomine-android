
import { initializeApp } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import { getAuth } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import { getFirestore } from
  "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDDSAPF3qsKLRAofnl0ACrNplG13sETAN4",
  authDomain: "cryptomine-app.firebaseapp.com",
  projectId: "cryptomine-app",
  storageBucket: "cryptomine-app.firebasestorage.app",
  messagingSenderId: "670861784159",
  appId: "1:670861784159:web:c980d1d7f56aac169b97ea",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
