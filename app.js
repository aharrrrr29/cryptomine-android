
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
  serverTimestamp,
  runTransaction
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// =====================================
// ELEMENT HTML
// =====================================

const getElement = (id) => document.getElementById(id);

const coinBalance = getElement("coinBalance");
const rewardBalance = getElement("rewardBalance");
const totalMining = getElement("totalMining");

const miningStatus = getElement("miningStatus");
const miningTimer = getElement("miningTimer");
const miningProgress = getElement("miningProgress");
const miningSpeed = getElement("miningSpeed");

const mineButton = getElement("mineButton");
const checkinButton = getElement("checkinButton");

const displayNameInput = getElement("displayName");
const emailInput = getElement("email");
const passwordInput = getElement("password");

const registerButton = getElement("registerButton");
const loginButton = getElement("loginButton");
const logoutButton = getElement("logoutButton");

const authMessage = getElement("authMessage");

// =====================================
// KONFIGURASI
// =====================================


const MINING_DURATION = 60 * 60 * 1000;
const CHECKIN_REWARD = 0.1;

const MACHINE_RATES = {
  1: 1,
  2: 1.5,
  3: 2,
  4: 2.5,
  5: 3
};

const UPGRADE_COSTS = {
  1: 10,
  2: 25,
  3: 50,
  4: 100
};

function getMiningRate(level = machineLevel) {
  return MACHINE_RATES[level] || 1;
}

function getUpgradeCost(level = machineLevel) {
  return UPGRADE_COSTS[level] || 0;
}


let coins = 0;
let total = 0;
let reward = 0;

let lastCheckin = "";
let currentUser = null;

let mining = false;
let startTime = 0;
let miningInterval = null;
let completionInProgress = false;

let machineLevel = 1;
let miningRateAtStart = 1;


// =====================================
// PESAN
// =====================================

function setMessage(message) {
  if (authMessage) {
    authMessage.textContent = message;
  }
}

function showError(error) {
  console.error("CryptoMine error:", error);

  const messages = {
    "auth/email-already-in-use":
      "Email sudah digunakan.",

    "auth/invalid-email":
      "Format email tidak valid.",

    "auth/weak-password":
      "Password minimal 6 karakter.",

    "auth/invalid-credential":
      "Email atau password salah.",

    "auth/network-request-failed":
      "Periksa koneksi internet.",

    "auth/operation-not-allowed":
      "Aktifkan Email/Password di Firebase.",

    "permission-denied":
      "Akses Firestore ditolak. Periksa Firestore Rules."
  };

  setMessage(
    messages[error?.code] ||
    "Terjadi kesalahan: " +
    (error?.message || "Tidak diketahui.")
  );
}

// =====================================
// TANGGAL
// =====================================

function getToday() {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// =====================================
// DASHBOARD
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
    totalMining.textContent =
      total.toFixed(4) + " CMC";
  }

  if (miningSpeed) {
    miningSpeed.textContent = "1 CMC/jam";
  }
}

function updateUpgradeDisplay() {
  const levelElement = getElement("machineLevel");
  const rateElement = getElement("machineRate");
  const costElement = getElement("upgradeCost");
  const button = getElement("upgradeButton");
  const message = getElement("upgradeMessage");

  const rate = getMiningRate();
  const cost = getUpgradeCost();

  if (levelElement) {
    levelElement.textContent = "Level " + machineLevel;
  }

  if (rateElement) {
    rateElement.textContent = rate + " CMC/jam";
  }

  if (costElement) {
    costElement.textContent =
      cost > 0 ? cost + " CMC" : "LEVEL MAKSIMUM";
  }

  if (button) {
    button.disabled =
      !currentUser || machineLevel >= 5;

    button.textContent =
      machineLevel >= 5
        ? "LEVEL MAKSIMUM"
        : "🚀 UPGRADE SEKARANG";
  }

  if (message) {
    message.textContent =
      machineLevel >= 5
        ? "Mesin mencapai level maksimum!"
        : "Saldo Anda: " + coins.toFixed(4) + " CMC";
  }
}


// =====================================
// DATABASE
// =====================================

async function saveUserData(extra = {}) {
  if (!currentUser) return false;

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
    showError(error);
    return false;
  }
}

// =====================================
// TIMER
// =====================================

function clearMiningTimer() {
  if (miningInterval !== null) {
    clearInterval(miningInterval);
    miningInterval = null;
  }
}

function stopMining(status = "Idle") {
  clearMiningTimer();

  mining = false;
  startTime = 0;
  completionInProgress = false;

  if (miningStatus) {
    miningStatus.textContent = status;
  }

  if (miningProgress) {
    miningProgress.style.width = "0%";
  }

  if (miningTimer) {
    miningTimer.textContent = "Siap untuk memulai mining";
  }

  if (mineButton) {
    mineButton.textContent = "⚡ MULAI MINING";
    mineButton.disabled = !currentUser;
  }
}

// =====================================
// TAMPILAN MINING
// =====================================

function updateMiningDisplay() {
  if (!mining || !startTime) return;

  const elapsed = Math.max(0, Date.now() - startTime);

  const progress = Math.min(
    (elapsed / MINING_DURATION) * 100,
    100
  );

  const remaining = Math.max(
    0,
    MINING_DURATION - elapsed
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
  if (
    !mining ||
    completionInProgress ||
    !currentUser
  ) {
    return;
  }

  completionInProgress = true;

  const user = currentUser;

  clearMiningTimer();

  const oldCoins = coins;
  const oldTotal = total;

  coins += MINING_RATE;
  total += MINING_RATE;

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

    setMessage("Mining selesai! Kamu mendapatkan 1 CMC.");

  } catch (error) {
    coins = oldCoins;
    total = oldTotal;

    updateDashboard();

    if (miningStatus) {
      miningStatus.textContent = "Gagal menyimpan hasil";
    }

    if (miningTimer) {
      miningTimer.textContent =
        "Hasil mining belum tersimpan. Silakan muat ulang.";
    }

    showError(error);

  } finally {
    completionInProgress = false;
  }
}

// =====================================
// MULAI TIMER
// =====================================

function runMiningTimer() {
  clearMiningTimer();

  mining = true;

  updateMiningDisplay();

  miningInterval = setInterval(async () => {
    if (!mining) return;

    if (Date.now() - startTime >= MINING_DURATION) {
      await completeMining();
    } else {
      updateMiningDisplay();
    }
  }, 1000);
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

  setMessage("Menyiapkan mining...");

  try {
    const saved = await saveUserData({
      miningStartedAt: startedAt
    });

    if (!saved) {
      if (mineButton) {
        mineButton.disabled = false;
        mineButton.textContent = "⚡ MULAI MINING";
      }
      return;
    }

    if (currentUser?.uid !== user.uid) return;

    startTime = startedAt;

    runMiningTimer();

    setMessage("Mining berhasil dimulai!");

  } catch (error) {
    showError(error);

    if (mineButton) {
      mineButton.disabled = false;
      mineButton.textContent = "⚡ MULAI MINING";
    }
  }
}

// =====================================
// LOAD DATA USER
// =====================================

async function loadUserStats(uid) {
  const user = currentUser;

  stopMining("Memuat data...");

  try {
    const userRef = doc(db, "users", uid);
    const snapshot = await getDoc(userRef);

    if (currentUser?.uid !== uid) return;

    if (snapshot.exists()) {
      const data = snapshot.data();

      coins = Number(data.coins) || 0;
      total = Number(data.totalMining) || 0;
      reward = Number(data.reward) || 0;

      lastCheckin =
        typeof data.lastCheckin === "string"
          ? data.lastCheckin
          : "";

      const savedStart =
        Number(data.miningStartedAt) || 0;

      updateDashboard();

      if (savedStart > 0) {
        startTime = savedStart;

        if (
          Date.now() - startTime >= MINING_DURATION
        ) {
          mining = true;
          await completeMining();
        } else {
          runMiningTimer();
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

    if (checkinButton) {
      checkinButton.disabled =
        !currentUser || lastCheckin === getToday();

      checkinButton.textContent =
        lastCheckin === getToday() ? "Sudah Klaim" : "Klaim";
    }

  } catch (error) {
    showError(error);
    stopMining("Gagal memuat data");
  }
}

// =====================================
// TOMBOL MINING
// =====================================

mineButton?.addEventListener("click", startMining);

// =====================================
// DAILY CHECK-IN
// =====================================

checkinButton?.addEventListener("click", async () => {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  if (lastCheckin === getToday()) {
    alert("Kamu sudah check-in hari ini!");
    return;
  }

  const oldCoins = coins;
  const oldCheckin = lastCheckin;

  checkinButton.disabled = true;

  coins += CHECKIN_REWARD;
  lastCheckin = getToday();

  updateDashboard();

  const saved = await saveUserData();

  if (!saved) {
    coins = oldCoins;
    lastCheckin = oldCheckin;

    updateDashboard();

    checkinButton.disabled = false;
    checkinButton.textContent = "Klaim";

    return;
  }

  checkinButton.textContent = "Sudah Klaim";

  alert("Berhasil! Kamu mendapatkan 0.1 CMC.");
});

// =====================================
// REGISTRASI
// =====================================

registerButton?.addEventListener("click", async () => {
  const name = displayNameInput?.value.trim() || "";
  const email = emailInput?.value.trim() || "";
  const password = passwordInput?.value || "";

  if (!name || !email || !password) {
    setMessage("Lengkapi nama, email, dan password.");
    return;
  }

  if (password.length < 6) {
    setMessage("Password minimal 6 karakter.");
    return;
  }

  registerButton.disabled = true;

  setMessage("Membuat akun...");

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

    setMessage("Pendaftaran berhasil! Selamat datang di CryptoMine.");

  } catch (error) {
    showError(error);

  } finally {
    registerButton.disabled = false;
  }
});

// =====================================
// LOGIN
// =====================================

loginButton?.addEventListener("click", async () => {
  const email = emailInput?.value.trim() || "";
  const password = passwordInput?.value || "";

  if (!email || !password) {
    setMessage("Masukkan email dan password.");
    return;
  }

  loginButton.disabled = true;

  setMessage("Sedang login...");

  try {
    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    if (passwordInput) {
      passwordInput.value = "";
    }

    setMessage("Login berhasil!");

  } catch (error) {
    showError(error);

  } finally {
    loginButton.disabled = false;
  }
});

// =====================================
// LOGOUT
// =====================================

logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;

  try {
    // Jangan hapus waktu mining dari Firestore.
    // Supaya mining dapat dilanjutkan saat login kembali.

    clearMiningTimer();

    mining = false;
    startTime = 0;
    completionInProgress = false;

    await signOut(auth);

    setMessage("Berhasil logout.");

  } catch (error) {
    showError(error);

  } finally {
    logoutButton.disabled = false;
  }
});

// =====================================
// STATUS LOGIN
// =====================================

onAuthStateChanged(auth, async (user) => {
  currentUser = user;

  if (user) {
    setMessage(
      "Login sebagai: " + (user.email || user.uid)
    );

    if (registerButton) registerButton.hidden = true;
    if (loginButton) loginButton.hidden = true;
    if (logoutButton) logoutButton.hidden = false;

    if (displayNameInput) {
      displayNameInput.hidden = true;
    }

    if (mineButton) mineButton.disabled = true;
    if (checkinButton) checkinButton.disabled = true;

    await loadUserStats(user.uid);

  } else {
    stopMining("Belum login");

    coins = 0;
    total = 0;
    reward = 0;
    lastCheckin = "";

    updateDashboard();

    setMessage("Silakan daftar atau login.");

    if (registerButton) registerButton.hidden = false;
    if (loginButton) loginButton.hidden = false;
    if (logoutButton) logoutButton.hidden = true;

    if (displayNameInput) {
      displayNameInput.hidden = false;
    }

    if (checkinButton) {
      checkinButton.disabled = true;
      checkinButton.textContent = "Klaim";
    }
  }
});

// =====================================
// MENU UTAMA
// =====================================

function scrollToSection(id) {
  const element = getElement(id);

  if (element) {
    element.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
}

function openFeature(name) {
  alert(
    "Fitur " + name +
    " sedang dalam pengembangan."
  );
}

getElement("menuMining")?.addEventListener("click", () => {
  scrollToSection("miningSection");
});

getElement("menuUpgrade")?.addEventListener("click", () => {
  openFeature("Upgrade");
});

getElement("menuMissions")?.addEventListener("click", () => {
  openFeature("Missions");
});

getElement("menuReferral")?.addEventListener("click", () => {
  openFeature("Referral");
});

getElement("menuPremium")?.addEventListener("click", () => {
  openFeature("Premium");
});

getElement("menuWallet")?.addEventListener("click", () => {
  openFeature("Wallet");
});

// =====================================
// NAVIGASI BAWAH
// =====================================

function setActiveNav(activeId) {
  document.querySelectorAll(".bottom-nav button")
    .forEach((button) => {
      button.classList.toggle(
        "active",
        button.id === activeId
      );
    });
}

getElement("navHome")?.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
  setActiveNav("navHome");
});

getElement("navMining")?.addEventListener("click", () => {
  scrollToSection("miningSection");
  setActiveNav("navMining");
});

getElement("navRewards")?.addEventListener("click", () => {
  scrollToSection("rewardsSection");
  setActiveNav("navRewards");
});

getElement("navProfile")?.addEventListener("click", () => {
  scrollToSection("authSection");
  setActiveNav("navProfile");
});


// =====================================
// MULAI DASHBOARD
// =====================================

updateDashboard();

console.log("CryptoMine app.js berhasil dimuat.");
