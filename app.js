
import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  doc,
  setDoc,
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

const miningDuration = 60 * 60 * 1000;
const miningRate = 1;

function updateDashboard() {
  if (coinBalance) coinBalance.textContent = coins.toFixed(4);
  if (rewardBalance) {
    rewardBalance.textContent =
      "Rp" + reward.toLocaleString("id-ID");
  }
  if (totalMining) {
    totalMining.textContent = total.toFixed(4) + " CMC";
  }
}

function startMining() {
  if (mining) return;

  mining = true;
  startTime = Date.now();

  if (miningStatus) miningStatus.textContent = "Aktif";
  if (mineButton) {
    mineButton.textContent = "MINING AKTIF";
    mineButton.disabled = true;
  }

  miningInterval = setInterval(() => {
    const elapsed = Date.now() - startTime;
    const progress = Math.min(
      elapsed / miningDuration * 100,
      100
    );

    if (miningProgress) {
      miningProgress.style.width = progress + "%";
    }

    const remaining = Math.max(
      0,
      miningDuration - elapsed
    );

    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor(
      (remaining % 60000) / 1000
    );

    if (miningTimer) {
      miningTimer.textContent =
        "Sisa waktu: " + minutes + "m " + seconds + "s";
    }

    if (elapsed >= miningDuration) {
      coins += miningRate;
      total += miningRate;

      clearInterval(miningInterval);
      mining = false;

      if (miningStatus) {
        miningStatus.textContent = "Selesai";
      }

      if (miningTimer) {
        miningTimer.textContent =
          "Mining selesai! 1 CMC diperoleh.";
      }

      if (mineButton) {
        mineButton.textContent = "MULAI MINING LAGI";
        mineButton.disabled = false;
      }

      updateDashboard();
    }
  }, 1000);
}

if (mineButton) {
  mineButton.addEventListener("click", startMining);
}

if (checkinButton) {
  checkinButton.addEventListener("click", () => {
    const today = new Date().toDateString();

    if (lastCheckin === today) {
      alert("Kamu sudah melakukan check-in hari ini!");
      return;
    }

    coins += 0.1;
    lastCheckin = today;

    updateDashboard();

    alert("Berhasil! Kamu mendapatkan 0.1 CMC.");
  });
}

// =================================
// PESAN ERROR
// =================================

function showError(error) {
  const messages = {
    "auth/email-already-in-use":
      "Email sudah digunakan.",
    "auth/invalid-email":
      "Format email tidak valid.",
    "auth/weak-password":
      "Password terlalu lemah. Gunakan minimal 6 karakter.",
    "auth/invalid-credential":
      "Email atau password salah.",
    "auth/user-disabled":
      "Akun ini dinonaktifkan.",
    "auth/operation-not-allowed":
      "Aktifkan Email/Password di Firebase Authentication.",
    "permission-denied":
      "Akses database ditolak. Periksa Firestore Rules."
  };

  const message =
    messages[error.code] ||
    "Terjadi kesalahan: " + error.message;

  if (authMessage) authMessage.textContent = message;

  console.error(error);
}

// =================================
// REGISTRASI
// =================================

if (registerButton) {
  registerButton.addEventListener("click", async () => {
    const name = displayNameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!name || !email || !password) {
      authMessage.textContent =
        "Lengkapi nama, email, dan password.";
      return;
    }

    if (password.length < 6) {
      authMessage.textContent =
        "Password minimal 6 karakter.";
      return;
    }

    registerButton.disabled = true;
    authMessage.textContent = "Membuat akun...";

    try {
      const result =
        await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );

      await setDoc(
        doc(db, "users", result.user.uid),
        {
          uid: result.user.uid,
          email: result.user.email,
          displayName: name,
          createdAt: serverTimestamp()
        }
      );

      authMessage.textContent =
        "Pendaftaran berhasil! Selamat datang di CryptoMine.";

      passwordInput.value = "";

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
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      authMessage.textContent =
        "Masukkan email dan password.";
      return;
    }

    loginButton.disabled = true;
    authMessage.textContent = "Sedang login...";

    try {
      await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      authMessage.textContent =
        "Login berhasil! Selamat datang kembali.";

      passwordInput.value = "";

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
    try {
      await signOut(auth);

      authMessage.textContent =
        "Kamu berhasil logout.";

    } catch (error) {
      showError(error);
    }
  });
}

// =================================
// STATUS LOGIN OTOMATIS
// =================================

onAuthStateChanged(auth, (user) => {
  if (user) {
    if (authMessage) {
      authMessage.textContent =
        "Login sebagai: " + user.email;
    }

    if (registerButton) registerButton.hidden = true;
    if (loginButton) loginButton.hidden = true;
    if (logoutButton) logoutButton.hidden = false;

    if (displayNameInput) {
      displayNameInput.hidden = true;
    }

  } else {
    if (authMessage) {
      authMessage.textContent =
        "Silakan daftar atau login.";
    }

    if (registerButton) registerButton.hidden = false;
    if (loginButton) loginButton.hidden = false;
    if (logoutButton) logoutButton.hidden = true;

    if (displayNameInput) {
      displayNameInput.hidden = false;
    }
  }
});

updateDashboard();
