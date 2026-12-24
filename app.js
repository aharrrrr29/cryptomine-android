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
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =================================
// ELEMENT DASHBOARD
// =================================

const coinBalance = document.getElementById("coinBalance");
const rewardBalance = document.getElementById("rewardBalance");
const totalMining = document.getElementById("totalMining");
const miningStatus = document.getElementById("miningStatus");
const miningTimer = document.getElementById("miningTimer");
const miningProgress = document.getElementById("miningProgress");
const mineButton = document.getElementById("mineButton");
const checkinButton = document.getElementById("checkinButton");

// =================================
// ELEMENT LOGIN
// =================================

const displayNameInput = document.getElementById("displayName");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const registerButton = document.getElementById("registerButton");
const loginButton = document.getElementById("loginButton");
const logoutButton = document.getElementById("logoutButton");

const authMessage = document.getElementById("authMessage");

// =================================
// DATA MINING PROTOTYPE
// =================================

let coins = 0;
let total = 0;
let reward = 0;
let mining = false;
let startTime = 0;
let miningInterval = null;
let lastCheckin = "";
let currentUser = null;

const miningDuration = 60 * 60 * 1000;
const miningRate = 1;

function setAuthMessage(text) {
  if (authMessage) {
    authMessage.textContent = text;
  }
}

function updateDashboard() {
  if (coinBalance) coinBalance.textContent = coins.toFixed(4);
  if (rewardBalance) {
    rewardBalance.textContent = "Rp" + reward.toLocaleString("id-ID");
  }
  if (totalMining) {
    totalMining.textContent = total.toFixed(4) + " CMC";
  }
}

function stopMining(statusText = "Idle", timerText = "") {
  if (miningInterval !== null) {
    clearInterval(miningInterval);
    miningInterval = null;
  }
  mining = false;
  startTime = 0;

  if (miningStatus) miningStatus.textContent = statusText;
  if (timerText && miningTimer) miningTimer.textContent = timerText;
  if (miningProgress) miningProgress.style.width = "0%";
  if (mineButton) {
    mineButton.textContent = "MULAI MINING";
    mineButton.disabled = false;
  }
}

async function syncUserStats() {
  if (!currentUser) return;
  try {
    await updateDoc(doc(db, "users", currentUser.uid), {
      coins,
      totalMining: total,
      reward,
      lastCheckin,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error("Gagal sinkronisasi data user:", error);
  }
}

async function loadUserStats(uid) {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) {
      const data = snap.data();
      coins = Number(data.coins) || 0;
      total = Number(data.totalMining) || 0;
      reward = Number(data.reward) || 0;
      lastCheckin = typeof data.lastCheckin === "string" ? data.lastCheckin : "";
    } else {
      coins = 0;
      total = 0;
      reward = 0;
      lastCheckin = "";
    }
  } catch (error) {
    console.error("Gagal memuat data user:", error);
  }
  updateDashboard();
}

function startMining() {
  if (mining) return;

  stopMining();
  mining = true;
  startTime = Date.now();

  if (miningStatus) miningStatus.textContent = "Aktif";
  if (mineButton) {
    mineButton.textContent = "MINING AKTIF";
    mineButton.disabled = true;
  }

  miningInterval = setInterval(async () => {
    const elapsed = Date.now() - startTime;
    const progress = Math.min((elapsed / miningDuration) * 100, 100);

    if (miningProgress) {
      miningProgress.style.width = progress + "%";
    }

    const remaining = Math.max(0, miningDuration - elapsed);
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);

    if (miningTimer) {
      miningTimer.textContent = `Sisa waktu: ${minutes}m ${seconds}s`;
    }

    if (elapsed >= miningDuration) {
      coins += miningRate;
      total += miningRate;

      clearInterval(miningInterval);
      miningInterval = null;
      mining = false;

      if (miningStatus) miningStatus.textContent = "Selesai";
      if (miningTimer) {
        miningTimer.textContent = "Mining selesai! 1 CMC diperoleh.";
      }
      if (mineButton) {
        mineButton.textContent = "MULAI MINING LAGI";
        mineButton.disabled = false;
      }

      updateDashboard();
      await syncUserStats();
    }
  }, 1000);
}

if (mineButton) {
  mineButton.addEventListener("click", startMining);
}

if (checkinButton) {
  checkinButton.addEventListener("click", async () => {
    const today = new Date().toDateString();

    if (lastCheckin === today) {
      alert("Kamu sudah melakukan check-in hari ini!");
      return;
    }

    coins += 0.1;
    lastCheckin = today;

    updateDashboard();
    await syncUserStats();

    alert("Berhasil! Kamu mendapatkan 0.1 CMC.");
  });
}

// =================================
// PESAN ERROR
// =================================

function showError(error) {
  const code = error?.code || "";
  const messages = {
    "auth/email-already-in-use": "Email sudah digunakan.",
    "auth/invalid-email": "Format email tidak valid.",
    "auth/weak-password": "Password terlalu lemah. Gunakan minimal 6 karakter.",
    "auth/invalid-credential": "Email atau password salah.",
    "auth/user-disabled": "Akun ini dinonaktifkan.",
    "auth/operation-not-allowed": "Aktifkan Email/Password di Firebase Authentication.",
    "permission-denied": "Akses database ditolak. Periksa Firestore Rules."
  };

  const fallback = error?.message || "Kesalahan tidak diketahui.";
  const message = messages[code] || "Terjadi kesalahan: " + fallback;

  setAuthMessage(message);
  console.error(error);
}

// =================================
// REGISTRASI
// =================================

if (registerButton) {
  registerButton.addEventListener("click", async () => {
    const name = displayNameInput?.value.trim() || "";
    const email = emailInput?.value.trim() || "";
    const password = passwordInput?.value || "";

    if (!name || !email || !password) {
      setAuthMessage("Lengkapi nama, email, dan password.");
      return;
    }

    if (password.length < 6) {
      setAuthMessage("Password minimal 6 karakter.");
      return;
    }

    registerButton.disabled = true;
    setAuthMessage("Membuat akun...");

    try {
      const result = await createUserWithEmailAndPassword(auth, email, password);

      await setDoc(doc(db, "users", result.user.uid), {
        uid: result.user.uid,
        email: result.user.email,
        displayName: name,
        coins: 0,
        totalMining: 0,
        reward: 0,
        lastCheckin: "",
        createdAt: serverTimestamp()
      });

      if (passwordInput) passwordInput.value = "";
      setAuthMessage("Pendaftaran berhasil! Selamat datang di CryptoMine.");
    } catch (error) {
      showError(error);
    } finally {
      registerButton.disabled = false;
    }
  });
}

// =================================
// LOGIN
// =================================

if (loginButton) {
  loginButton.addEventListener("click", async () => {
    const email = emailInput?.value.trim() || "";
    const password = passwordInput?.value || "";

    if (!email || !password) {
      setAuthMessage("Masukkan email dan password.");
      return;
    }

    loginButton.disabled = true;
    setAuthMessage("Sedang login...");

    try {
      await signInWithEmailAndPassword(auth, email, password);
      if (passwordInput) passwordInput.value = "";
      setAuthMessage("Login berhasil! Selamat datang kembali.");
    } catch (error) {
      showError(error);
    } finally {
      loginButton.disabled = false;
    }
  });
}

// =================================
// LOGOUT
// =================================

if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    try {
      stopMining("Idle", "");
      await signOut(auth);
      setAuthMessage("Kamu berhasil logout.");
    } catch (error) {
      showError(error);
    } finally {
      logoutButton.disabled = false;
    }
  });
}

// =================================
// STATUS LOGIN OTOMATIS
// =================================

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  if (user) {
    setAuthMessage("Login sebagai: " + (user.email || user.uid));

    if (registerButton) registerButton.hidden = true;
    if (loginButton) loginButton.hidden = true;
    if (logoutButton) logoutButton.hidden = false;
    if (displayNameInput) displayNameInput.hidden = true;

    await loadUserStats(user.uid);
  } else {
    stopMining("Idle", "");
    coins = 0;
    total = 0;
    reward = 0;
    lastCheckin = "";
    updateDashboard();

    setAuthMessage("Silakan daftar atau login.");

    if (registerButton) registerButton.hidden = false;
    if (loginButton) loginButton.hidden = false;
    if (logoutButton) logoutButton.hidden = true;
    if (displayNameInput) displayNameInput.hidden = false;
  }
});

updateDashboard();
