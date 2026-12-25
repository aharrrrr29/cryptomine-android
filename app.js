
import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

/* =====================================
   CRYPTOMINE MODE A
   SALDO TERKUNCI
===================================== */

const MAX_HISTORY = 20;

let currentUser = null;
let userData = null;
let isProcessing = false;

/* =====================================
   HTML ELEMENT HELPER
===================================== */

const $ = (id) => document.getElementById(id);

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setMessage(id, message, isError = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#ff6464" : "#43d9a3";
}

function formatCMC(value) {
  return Number(value || 0).toFixed(2);
}

function showError(error) {
  console.error("CryptoMine:", error);

  const messages = {
    "auth/email-already-in-use": "Email sudah terdaftar.",
    "auth/invalid-email": "Format email tidak valid.",
    "auth/weak-password": "Password minimal 6 karakter.",
    "auth/invalid-credential": "Email atau password salah.",
    "auth/network-request-failed": "Periksa koneksi internet.",
    "permission-denied": "Akses Firestore ditolak. Periksa Rules dan App Check."
  };

  const message =
    messages[error?.code] ||
    error?.message ||
    "Terjadi kesalahan.";

  setMessage("authMessage", message, true);
  setMessage("upgradeMessage", message, true);
}

/* =====================================
   FIRESTORE REFERENCES
===================================== */

function userRef(uid = currentUser?.uid) {
  if (!uid) throw new Error("Pengguna belum login.");

  return doc(db, "users", uid);
}

function transactionRef(uid = currentUser?.uid) {
  if (!uid) throw new Error("Pengguna belum login.");

  return collection(db, "users", uid, "transactions");
}

/* =====================================
   CREATE USER PROFILE
===================================== */

async function createUserProfile(user, displayName = "") {
  const reference = userRef(user.uid);
  const snapshot = await getDoc(reference);

  if (snapshot.exists()) {
    return snapshot.data();
  }

  const initialData = {
    uid: user.uid,
    email: user.email || "",
    displayName: displayName || user.email || "CryptoMiner",

    coins: 0,
    totalMining: 0,
    reward: 0,

    machineLevel: 1,

    lastCheckin: "",

    miningStartedAt: null,
    miningRateAtStart: null,

    loginMissionClaimedDate: "",
    miningMissionAvailableDate: "",
    miningMissionClaimedDate: "",

    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(reference, initialData);

  return initialData;
}

/* =====================================
   REGISTER
===================================== */

async function register() {
  if (isProcessing) return;

  const displayName =
    $("displayName")?.value.trim() || "";

  const email =
    $("email")?.value.trim() || "";

  const password =
    $("password")?.value || "";

  if (!displayName || !email || !password) {
    setMessage(
      "authMessage",
      "Isi nama, email, dan password.",
      true
    );
    return;
  }

  if (password.length < 6) {
    setMessage(
      "authMessage",
      "Password minimal 6 karakter.",
      true
    );
    return;
  }

  isProcessing = true;

  try {
    const result =
      await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );

    await createUserProfile(
      result.user,
      displayName
    );

    setMessage(
      "authMessage",
      "Registrasi berhasil."
    );

  } catch (error) {
    showError(error);

  } finally {
    isProcessing = false;
  }
}

/* =====================================
   LOGIN
===================================== */

async function login() {
  if (isProcessing) return;

  const email =
    $("email")?.value.trim() || "";

  const password =
    $("password")?.value || "";

  if (!email || !password) {
    setMessage(
      "authMessage",
      "Masukkan email dan password.",
      true
    );
    return;
  }

  isProcessing = true;

  try {
    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    setMessage(
      "authMessage",
      "Login berhasil."
    );

  } catch (error) {
    showError(error);

  } finally {
    isProcessing = false;
  }
}

/* =====================================
   LOGOUT
===================================== */

async function logout() {
  try {
    await signOut(auth);

    currentUser = null;
    userData = null;

    setMessage(
      "authMessage",
      "Berhasil logout."
    );

  } catch (error) {
    showError(error);
  }
}

/* =====================================
   LOAD USER DATA
===================================== */

async function loadUserStats() {
  if (!currentUser) return;

  try {
    await createUserProfile(currentUser);

    const snapshot =
      await getDoc(userRef());

    if (!snapshot.exists()) {
      throw new Error(
        "Profil pengguna tidak ditemukan."
      );
    }

    userData = snapshot.data();

    renderDashboard();

    await loadTransactionHistory();

  } catch (error) {
    showError(error);
  }
}

/* =====================================
   DASHBOARD
===================================== */

function renderDashboard() {
  if (!userData) return;

  const coins =
    Number(userData.coins || 0);

  const total =
    Number(userData.totalMining || 0);

  const reward =
    Number(userData.reward || 0);

  const level =
    Number(userData.machineLevel || 1);

  setText(
    "coinBalance",
    formatCMC(coins)
  );

  setText(
    "totalMining",
    formatCMC(total)
  );

  setText(
    "rewardBalance",
    formatCMC(reward)
  );

  setText(
    "machineLevel",
    level
  );

  setText(
    "profileName",
    userData.displayName || "CryptoMiner"
  );

  setText(
    "profileEmail",
    currentUser?.email || ""
  );

  setText(
    "profileUid",
    currentUser?.uid || ""
  );

  setText(
    "machineRate",
    "Mining dinonaktifkan"
  );

  setText(
    "miningSpeed",
    "Mining dinonaktifkan"
  );

  setText(
    "upgradeCost",
    "Sementara dinonaktifkan"
  );

  renderLockedFeatures();
}

/* =====================================
   MODE A - LOCKED FEATURES
===================================== */

function lockedMessage() {
  const message =
    "Fitur sementara dinonaktifkan demi perlindungan saldo CMC.";

  setMessage(
    "authMessage",
    message,
    true
  );

  setMessage(
    "upgradeMessage",
    message,
    true
  );
}

function disableButton(id, text) {
  const element = $(id);

  if (!element) return;

  element.disabled = true;
  element.textContent = text;
}

function renderLockedFeatures() {
  setText(
    "miningStatus",
    "Mining dinonaktifkan sementara"
  );

  setText(
    "miningTimer",
    "00:00:00"
  );

  setText(
    "loginMissionStatus",
    "Dinonaktifkan sementara"
  );

  setText(
    "miningMissionStatus",
    "Dinonaktifkan sementara"
  );

  const progress = $("miningProgress");

  if (progress) {
    progress.style.width = "0%";
  }

  disableButton(
    "mineButton",
    "Mining Dinonaktifkan"
  );

  disableButton(
    "upgradeButton",
    "Upgrade Dinonaktifkan"
  );

  disableButton(
    "checkinButton",
    "Check-in Dinonaktifkan"
  );

  disableButton(
    "loginMissionButton",
    "Misi Dinonaktifkan"
  );

  disableButton(
    "miningMissionButton",
    "Misi Dinonaktifkan"
  );
}

/* =====================================
   DISABLED ACTIONS
===================================== */

function startMining() {
  lockedMessage();
}

function completeMining() {
  lockedMessage();
}

function upgradeMachine() {
  lockedMessage();
}

function claimDailyReward() {
  lockedMessage();
}

function claimMission() {
  lockedMessage();
}

/* =====================================
   TRANSACTION HISTORY
===================================== */

async function loadTransactionHistory() {
  if (!currentUser) return;

  const container =
    $("transactionHistoryList");

  if (!container) return;

  try {
    const historyQuery = query(
      transactionRef(),
      orderBy("createdAt", "desc"),
      limit(MAX_HISTORY)
    );

    const snapshot =
      await getDocs(historyQuery);

    container.replaceChildren();

    if (snapshot.empty) {
      const empty =
        document.createElement("p");

      empty.textContent =
        "Belum ada riwayat transaksi.";

      container.appendChild(empty);
      return;
    }

    snapshot.forEach((item) => {
      const data = item.data();

      const row =
        document.createElement("div");

      row.className =
        "transaction-item";

      const title =
        document.createElement("span");

      title.textContent =
        data.description ||
        data.type ||
        "Transaksi";

      const amount =
        document.createElement("span");

      const value =
        Number(data.amount || 0);

      amount.textContent =
        (value > 0 ? "+" : "") +
        formatCMC(value) +
        " CMC";

      const date =
        document.createElement("small");

      if (data.createdAt?.toDate) {
        date.textContent =
          data.createdAt
            .toDate()
            .toLocaleString("id-ID");
      } else {
        date.textContent =
          "Waktu tidak tersedia";
      }

      row.append(title, amount, date);

      container.appendChild(row);
    });

  } catch (error) {
    console.error(
      "Riwayat transaksi gagal:",
      error
    );

    container.textContent =
      "Riwayat transaksi gagal dimuat.";
  }
}

/* =====================================
   AUTH STATE
===================================== */

onAuthStateChanged(
  auth,
  async (user) => {
    currentUser = user;
    userData = null;

    if (user) {
      if ($("authSection")) {
        $("authSection").style.display =
          "none";
      }

      await loadUserStats();

    } else {
      if ($("authSection")) {
        $("authSection").style.display =
          "";
      }

      setText("coinBalance", "0.00");
      setText("totalMining", "0.00");
      setText("rewardBalance", "0.00");

      setText(
        "miningStatus",
        "Belum login"
      );

      setText(
        "miningTimer",
        "00:00:00"
      );

      if ($("transactionHistoryList")) {
        $("transactionHistoryList")
          .textContent =
          "Login untuk melihat riwayat transaksi.";
      }
    }
  }
);

/* =====================================
   BUTTON EVENTS
===================================== */

$("registerButton")?.addEventListener(
  "click",
  register
);

$("loginButton")?.addEventListener(
  "click",
  login
);

$("logoutButton")?.addEventListener(
  "click",
  logout
);

$("mineButton")?.addEventListener(
  "click",
  startMining
);

$("upgradeButton")?.addEventListener(
  "click",
  upgradeMachine
);

$("checkinButton")?.addEventListener(
  "click",
  claimDailyReward
);

$("loginMissionButton")?.addEventListener(
  "click",
  () => claimMission("login")
);

$("miningMissionButton")?.addEventListener(
  "click",
  () => claimMission("mining")
);

console.log(
  "CryptoMine Mode A berhasil dimuat."
);
