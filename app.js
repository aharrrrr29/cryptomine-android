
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
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================
// ELEMENT DASHBOARD
// =====================================

const coinBalance = document.getElementById("coinBalance");
const rewardBalance = document.getElementById("rewardBalance");
const totalMining = document.getElementById("totalMining");
const miningStatus = document.getElementById("miningStatus");
const miningTimer = document.getElementById("miningTimer");
const miningProgress = document.getElementById("miningProgress");

const mineButton = document.getElementById("mineButton");
const checkinButton = document.getElementById("checkinButton");

// =====================================
// ELEMENT LOGIN
// =====================================

const displayNameInput = document.getElementById("displayName");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const registerButton = document.getElementById("registerButton");
const loginButton = document.getElementById("loginButton");
const logoutButton = document.getElementById("logoutButton");

const authMessage = document.getElementById("authMessage");

// =====================================
// KONFIGURASI MINING
// =====================================

const miningDuration = 60 * 60 * 1000;
const miningRate = 1;
const checkinReward = 0.1;

let coins = 0;
let total = 0;
let reward = 0;

let mining = false;
let startTime = 0;
let miningInterval = null;
let completionInProgress = false;

let lastCheckin = "";
let currentUser = null;

// =====================================
// PESAN APLIKASI
// =====================================

function setAuthMessage(message) {
  if (authMessage) {
    authMessage.textContent = message;
  }
}

// =====================================
// FORMAT TANGGAL
// =====================================

function getToday() {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// =====================================
// UPDATE DASHBOARD
// =====================================

function updateDashboard() {
  if (coinBalance) {
    coinBalance.textContent = coins.toFixed(4);
  }

  if (rewardBalance) {
    rewardBalance.textContent =
      "Rp" + reward.toLocaleString("id-ID");
  }

  if (totalMining) {
    totalMining.textContent = total.toFixed(4) + " CMC";
  }
}

// =====================================
// SIMPAN DATA FIRESTORE
// =====================================

async function syncUserStats(extra = {}) {
  if (!currentUser) return;

  const user = currentUser;

  try {
    await setDoc(
      doc(db, "users", user.uid),
      {
        coins,
        totalMining: total,
        reward,
        lastCheckin,
        ...extra,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    return true;

  } catch (error) {
    console.error("Gagal menyimpan data:", error);
    showError(error);
    return false;
  }
}

// =====================================
// RESET TIMER LOKAL
// =====================================

function clearMiningTimer() {
  if (miningInterval !== null) {
    clearInterval(miningInterval);
    miningInterval = null;
  }
}

// =====================================
// STOP MINING
// =====================================

function stopMining(statusText = "Idle") {
  clearMiningTimer();

  mining = false;
  startTime = 0;
  completionInProgress = false;

  if (miningStatus) {
    miningStatus.textContent = statusText;
  }

  if (miningProgress) {
    miningProgress.style.width = "0%";
  }

  if (mineButton) {
    mineButton.textContent = "MULAI MINING";
    mineButton.disabled = !currentUser;
  }

  if (miningTimer) {
    miningTimer.textContent = "";
  }
}

// =====================================
// TAMPILKAN WAKTU MINING
// =====================================

function updateMiningDisplay() {
  if (!mining || !startTime) return;

  const elapsed = Date.now() - startTime;

  const progress = Math.min(
    (elapsed / miningDuration) * 100,
    100
  );

  const remaining = Math.max(
    0,
    miningDuration - elapsed
  );

  const minutes = Math.floor(remaining / 60000);

  const seconds = Math.floor(
    (remaining % 60000) / 1000
  );

  if (miningProgress) {
    miningProgress.style.width = progress + "%";
  }

  if (miningTimer) {
    miningTimer.textContent =
      `Sisa waktu: ${minutes}m ${seconds}s`;
  }

  if (miningStatus) {
    miningStatus.textContent = "Aktif";
  }

  if (mineButton) {
    mineButton.textContent = "MINING AKTIF";
    mineButton.disabled = true;
  }
}

// =====================================
// SELESAIKAN MINING
// =====================================

async function completeMining() {
  if (!mining || completionInProgress || !currentUser) {
    return;
  }

  completionInProgress = true;

  const user = currentUser;

  clearMiningTimer();

  coins += miningRate;
  total += miningRate;

  mining = false;
  startTime = 0;

  updateDashboard();

  if (miningStatus) {
    miningStatus.textContent = "Selesai";
  }

  if (miningTimer) {
    miningTimer.textContent =
      "Mining selesai! 1 CMC diperoleh.";
  }

  if (miningProgress) {
    miningProgress.style.width = "100%";
  }

  if (mineButton) {
    mineButton.textContent = "MULAI MINING LAGI";
    mineButton.disabled = false;
  }

  try {
    if (currentUser?.uid !== user.uid) return;

    await setDoc(
      doc(db, "users", user.uid),
      {
        coins,
        totalMining: total,
        reward,
        lastCheckin,
        miningStartedAt: null,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    setAuthMessage("Mining berhasil! Kamu mendapatkan 1 CMC.");

  } catch (error) {
    console.error("Gagal menyimpan hasil mining:", error);
    showError(error);

  } finally {
    completionInProgress = false;
  }
}

// =====================================
// MULAI MINING
// =====================================

async function startMining() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  if (mining) return;

  const user = currentUser;
  const startedAt = Date.now();

  if (mineButton) {
    mineButton.disabled = true;
    mineButton.textContent = "MEMULAI...";
  }

  setAuthMessage("Menyiapkan mining...");

  try {
    const saved = await syncUserStats({
      miningStartedAt: startedAt
    });

    if (!saved || currentUser?.uid !== user.uid) {
      if (currentUser?.uid === user.uid && mineButton) {
        mineButton.disabled = false;
        mineButton.textContent = "MULAI MINING";
      }
      return;
    }

    startTime = startedAt;
    mining = true;

    updateMiningDisplay();

    clearMiningTimer();

    miningInterval = setInterval(async () => {
      if (!mining) return;

      updateMiningDisplay();

      if (Date.now() - startTime >= miningDuration) {
        await completeMining();
      }
    }, 1000);

    setAuthMessage("Mining berhasil dimulai!");

  } catch (error) {
    showError(error);

    if (mineButton) {
      mineButton.disabled = false;
      mineButton.textContent = "MULAI MINING";
    }
  }
}

// =====================================
// MUAT DATA PENGGUNA
// =====================================

async function loadUserStats(uid) {
  const user = currentUser;

  try {
    const userRef = doc(db, "users", uid);
    const snap = await getDoc(userRef);

    if (currentUser?.uid !== uid) return;

    if (snap.exists()) {
      const data = snap.data();

      coins = Number(data.coins) || 0;
      total = Number(data.totalMining) || 0;
      reward = Number(data.reward) || 0;

      lastCheckin =
        typeof data.lastCheckin === "string"
          ? data.lastCheckin
          : "";

      const savedStart = Number(data.miningStartedAt) || 0;

      updateDashboard();

      // Pulihkan mining yang belum selesai

      if (savedStart > 0) {
        startTime = savedStart;
        mining = true;

        if (Date.now() - startTime >= miningDuration) {
          await completeMining();
        } else {
          updateMiningDisplay();

          clearMiningTimer();

          miningInterval = setInterval(async () => {
            if (!mining) return;

            updateMiningDisplay();

            if (Date.now() - startTime >= miningDuration) {
              await completeMining();
            }
          }, 1000);
        }
      } else {
        stopMining("Idle");
      }

    } else {
      coins = 0;
      total = 0;
      reward = 0;
      lastCheckin = "";

      await setDoc(userRef, {
        uid,
        email: user.email || "",
        displayName: user.displayName || "",
        coins: 0,
        totalMining: 0,
        reward: 0,
        lastCheckin: "",
        miningStartedAt: null,
        createdAt: serverTimestamp()
      });

      if (currentUser?.uid !== uid) return;

      stopMining("Idle");
      updateDashboard();
    }

  } catch (error) {
    console.error("Gagal memuat data:", error);
    showError(error);
  }
}

// =====================================
// TOMBOL MINING
// =====================================

if (mineButton) {
  mineButton.addEventListener("click", startMining);
}

// =====================================
// CHECK-IN HARIAN
// =====================================

if (checkinButton) {
  checkinButton.addEventListener("click", async () => {
    if (!currentUser) {
      alert("Silakan login terlebih dahulu!");
      return;
    }

    if (lastCheckin === getToday()) {
      alert("Kamu sudah melakukan check-in hari ini!");
      return;
    }

    const oldCoins = coins;
    const oldCheckin = lastCheckin;

    coins += checkinReward;
    lastCheckin = getToday();

    checkinButton.disabled = true;

    updateDashboard();

    const saved = await syncUserStats();

    if (!saved) {
      coins = oldCoins;
      lastCheckin = oldCheckin;
      updateDashboard();

      checkinButton.disabled = false;
      return;
    }

    checkinButton.disabled = false;

    alert("Berhasil! Kamu mendapatkan 0.1 CMC.");
  });
}

// =====================================
// PESAN ERROR FIREBASE
// =====================================

function showError(error) {
  const code = error?.code || "";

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

    "auth/network-request-failed":
      "Koneksi internet bermasalah.",

    "permission-denied":
      "Akses database ditolak. Periksa Firestore Rules."
  };

  const message =
    messages[code] ||
    "Terjadi kesalahan: " +
    (error?.message || "Tidak diketahui.");

  setAuthMessage(message);

  console.error("Firebase error:", error);
}

// =====================================
// REGISTRASI
// =====================================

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
      const result = await createUserWithEmailAndPassword(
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
          coins: 0,
          totalMining: 0,
          reward: 0,
          lastCheckin: "",
          miningStartedAt: null,
          createdAt: serverTimestamp()
        }
      );

      if (passwordInput) {
        passwordInput.value = "";
      }

      setAuthMessage(
        "Pendaftaran berhasil! Selamat datang di CryptoMine."
      );

    } catch (error) {
      showError(error);

    } finally {
      registerButton.disabled = false;
    }
  });
}

// =====================================
// LOGIN
// =====================================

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
      await signInWithEmailAndPassword(
        auth,
        email,
        password
      );

      if (passwordInput) {
        passwordInput.value = "";
      }

      setAuthMessage("Login berhasil!");

    } catch (error) {
      showError(error);

    } finally {
      loginButton.disabled = false;
    }
  });
}

// =====================================
// LOGOUT
// =====================================

if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;

    try {
      // Hentikan timer lokal.
      // Data waktu mining tetap tersimpan di Firestore.

      clearMiningTimer();

      mining = false;
      startTime = 0;
      completionInProgress = false;

      await signOut(auth);

      setAuthMessage("Kamu berhasil logout.");

    } catch (error) {
      showError(error);

    } finally {
      logoutButton.disabled = false;
    }
  });
}

// =====================================
// STATUS LOGIN OTOMATIS
// =====================================

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  if (user) {
    setAuthMessage(
      "Login sebagai: " + (user.email || user.uid)
    );

    if (registerButton) registerButton.hidden = true;
    if (loginButton) loginButton.hidden = true;
    if (logoutButton) logoutButton.hidden = false;

    if (displayNameInput) {
      displayNameInput.hidden = true;
    }

    await loadUserStats(user.uid);

  } else {
    stopMining("Idle");

    coins = 0;
    total = 0;
    reward = 0;
    lastCheckin = "";

    updateDashboard();

    setAuthMessage("Silakan daftar atau login.");

    if (registerButton) registerButton.hidden = false;
    if (loginButton) loginButton.hidden = false;
    if (logoutButton) logoutButton.hidden = true;

    if (displayNameInput) {
      displayNameInput.hidden = false;
    }
  }
});

// =====================================
// TAMPILKAN DATA AWAL
// =====================================

updateDashboard();
