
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

const $ = id => document.getElementById(id);

const coinBalance = $("coinBalance");
const rewardBalance = $("rewardBalance");
const totalMining = $("totalMining");

const miningStatus = $("miningStatus");
const miningTimer = $("miningTimer");
const miningProgress = $("miningProgress");
const miningSpeed = $("miningSpeed");

const mineButton = $("mineButton");
const checkinButton = $("checkinButton");

const displayNameInput = $("displayName");
const emailInput = $("email");
const passwordInput = $("password");

const registerButton = $("registerButton");
const loginButton = $("loginButton");
const logoutButton = $("logoutButton");

const authMessage = $("authMessage");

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

// =====================================
// DATA APLIKASI
// =====================================

let currentUser = null;

let coins = 0;
let total = 0;
let reward = 0;

let lastCheckin = "";

let machineLevel = 1;
let miningRateAtStart = 1;

let mining = false;
let startTime = 0;

let miningInterval = null;
let completionInProgress = false;

let authGeneration = 0;

// =====================================
// FUNGSI DASAR
// =====================================

function setMessage(message) {
  if (authMessage) {
    authMessage.textContent = message;
  }
}

function getToday() {
  const d = new Date();

  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

function getMiningRate(level = machineLevel) {
  return MACHINE_RATES[level] || 1;
}

function getUpgradeCost(level = machineLevel) {
  return UPGRADE_COSTS[level] || 0;
}

function showError(error) {
  console.error("CryptoMine:", error);

  const messages = {
    "auth/email-already-in-use":
      "Email sudah digunakan.",

    "auth/invalid-email":
      "Email tidak valid.",

    "auth/weak-password":
      "Password minimal 6 karakter.",

    "auth/invalid-credential":
      "Email atau password salah.",

    "auth/network-request-failed":
      "Periksa koneksi internet.",

    "permission-denied":
      "Akses database ditolak. Periksa Firestore Rules."
  };

  setMessage(
    messages[error?.code] ||
    error?.message ||
    "Terjadi kesalahan."
  );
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
    miningSpeed.textContent =
      getMiningRate() + " CMC/jam";
  }

  updateUpgradeDisplay();
}

// =====================================
// DATABASE
// =====================================

async function saveUserData(extra = {}) {

  if (!currentUser) return false;

  try {

    await setDoc(
      doc(db, "users", currentUser.uid),
      {
        coins,
        totalMining: total,
        reward,
        lastCheckin,
        machineLevel,
        miningRateAtStart,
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
// LOAD DATA
// =====================================

async function loadUserStats(uid) {

  stopMining("Memuat data...");

  try {

    const ref = doc(db, "users", uid);
    const snapshot = await getDoc(ref);

    if (currentUser?.uid !== uid) return;

    if (!snapshot.exists()) {

      const initialData = {
        uid,
        email: currentUser.email || "",
        displayName: currentUser.displayName || "",
        coins: 0,
        totalMining: 0,
        reward: 0,
        lastCheckin: "",
        machineLevel: 1,
        miningStartedAt: null,
        miningRateAtStart: 1,
        createdAt: serverTimestamp()
      };

      await setDoc(ref, initialData);

      if (currentUser?.uid !== uid) return;

      coins = 0;
      total = 0;
      reward = 0;
      lastCheckin = "";
      machineLevel = 1;

    } else {

      const data = snapshot.data();

      coins = Math.max(0, Number(data.coins) || 0);
      total = Math.max(0, Number(data.totalMining) || 0);
      reward = Math.max(0, Number(data.reward) || 0);

      lastCheckin = data.lastCheckin || "";

      machineLevel = Math.min(
        5,
        Math.max(1, Number(data.machineLevel) || 1)
      );

      miningRateAtStart =
        Number(data.miningRateAtStart) ||
        getMiningRate();

      const savedStart =
        Number(data.miningStartedAt) || 0;

      updateDashboard();

      if (savedStart > 0) {

        startTime = savedStart;
        mining = true;

        if (Date.now() - savedStart >= MINING_DURATION) {

          await completeMining(uid);

        } else {

          runMiningTimer();
        }

      } else {

        stopMining("Idle");
      }
    }

    if (currentUser?.uid !== uid) return;

    updateDashboard();
    updateCheckinButton();

    setMessage("Data akun berhasil dimuat.");

  } catch (error) {

    showError(error);
    stopMining("Gagal memuat data");
  }
}

// =====================================
// UPDATE DAILY CHECK-IN
// =====================================

function updateCheckinButton() {

  if (!checkinButton) return;

  const claimed = lastCheckin === getToday();

  checkinButton.disabled =
    !currentUser || claimed;

  checkinButton.textContent =
    claimed ? "Sudah Klaim" : "Klaim";
}

// =====================================
// STOP MINING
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
    miningTimer.textContent =
      "Siap untuk memulai mining";
  }

  if (mineButton) {

    mineButton.disabled = !currentUser;

    mineButton.textContent =
      "⚡ MULAI MINING";
  }
}

// =====================================
// TAMPILAN TIMER
// =====================================

function updateMiningDisplay() {

  if (!mining || !startTime) return;

  const elapsed = Math.max(
    0,
    Date.now() - startTime
  );

  const progress = Math.min(
    100,
    elapsed / MINING_DURATION * 100
  );

  const remaining = Math.max(
    0,
    MINING_DURATION - elapsed
  );

  const minutes = Math.floor(
    remaining / 60000
  );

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
// MULAI MINING
// =====================================

async function startMining() {

  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  if (mining || completionInProgress) return;

  const uid = currentUser.uid;
  const startedAt = Date.now();
  const rate = getMiningRate();

  mineButton.disabled = true;
  mineButton.textContent = "MEMULAI...";

  try {

    await runTransaction(db, async transaction => {

      const ref = doc(db, "users", uid);
      const snapshot = await transaction.get(ref);

      if (!snapshot.exists()) {
        throw new Error("Data akun tidak ditemukan.");
      }

      const data = snapshot.data();

      if (data.miningStartedAt) {
        throw new Error("Mining masih berjalan.");
      }

      transaction.update(ref, {
        miningStartedAt: startedAt,
        miningRateAtStart: rate,
        updatedAt: serverTimestamp()
      });

    });

    if (currentUser?.uid !== uid) return;

    startTime = startedAt;
    miningRateAtStart = rate;

    runMiningTimer();

    setMessage("Mining berhasil dimulai!");

  } catch (error) {

    showError(error);

    if (currentUser?.uid === uid) {
      mineButton.disabled = false;
      mineButton.textContent = "⚡ MULAI MINING";
    }
  }
}

// =====================================
// TIMER MINING
// =====================================

function runMiningTimer() {

  clearMiningTimer();

  mining = true;

  updateMiningDisplay();

  miningInterval = setInterval(() => {

    if (!mining) return;

    if (Date.now() - startTime >= MINING_DURATION) {

      completeMining(currentUser?.uid);

    } else {

      updateMiningDisplay();
    }

  }, 1000);
}

// =====================================
// SELESAIKAN MINING
// =====================================

async function completeMining(uid) {

  if (
    !uid ||
    currentUser?.uid !== uid ||
    completionInProgress
  ) return;

  completionInProgress = true;

  clearMiningTimer();

  try {

    const result = await runTransaction(
      db,
      async transaction => {

        const ref = doc(db, "users", uid);
        const snapshot = await transaction.get(ref);

        if (!snapshot.exists()) {
          throw new Error("Data akun tidak ditemukan.");
        }

        const data = snapshot.data();

        const savedStart =
          Number(data.miningStartedAt) || 0;

        if (!savedStart) {
          return { completed: false };
        }

        if (Date.now() - savedStart < MINING_DURATION) {
          throw new Error("Waktu mining belum selesai.");
        }

        const rate =
          Number(data.miningRateAtStart) || 1;

        const earned = rate;

        const newCoins =
          (Number(data.coins) || 0) + earned;

        const newTotal =
          (Number(data.totalMining) || 0) + earned;

        transaction.update(ref, {
          coins: newCoins,
          totalMining: newTotal,
          miningStartedAt: null,
          updatedAt: serverTimestamp()
        });

        return {
          completed: true,
          coins: newCoins,
          total: newTotal,
          earned
        };
      }
    );

    if (currentUser?.uid !== uid) return;

    if (!result.completed) {
      mining = false;
      stopMining("Idle");
      return;
    }

    coins = result.coins;
    total = result.total;

    mining = false;
    startTime = 0;

    updateDashboard();

    if (miningProgress) {
      miningProgress.style.width = "100%";
    }

    if (miningStatus) {
      miningStatus.textContent = "Selesai";
    }

    if (miningTimer) {
      miningTimer.textContent =
        `Mining selesai! +${result.earned} CMC`;
    }

    if (mineButton) {
      mineButton.disabled = false;
      mineButton.textContent = "MULAI MINING LAGI";
    }

    setMessage(
      `Selamat! Kamu mendapatkan ${result.earned} CMC.`
    );

  } catch (error) {

    showError(error);

    if (currentUser?.uid === uid) {
      stopMining("Gagal menyimpan");
    }

  } finally {

    completionInProgress = false;
  }
}

// =====================================
// DAILY CHECK-IN
// =====================================

checkinButton?.addEventListener("click", async () => {

  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  const uid = currentUser.uid;

  checkinButton.disabled = true;

  try {

    const result = await runTransaction(
      db,
      async transaction => {

        const ref = doc(db, "users", uid);
        const snapshot = await transaction.get(ref);

        if (!snapshot.exists()) {
          throw new Error("Data akun tidak ditemukan.");
        }

        const data = snapshot.data();

        if (data.lastCheckin === getToday()) {
          throw new Error("Kamu sudah klaim hari ini.");
        }

        const newCoins =
          (Number(data.coins) || 0) + CHECKIN_REWARD;

        transaction.update(ref, {
          coins: newCoins,
          lastCheckin: getToday(),
          updatedAt: serverTimestamp()
        });

        return newCoins;
      }
    );

    if (currentUser?.uid !== uid) return;

    coins = result;
    lastCheckin = getToday();

    updateDashboard();
    updateCheckinButton();

    alert("Berhasil! Kamu mendapatkan 0.1 CMC.");

  } catch (error) {

    showError(error);
    updateCheckinButton();
  }
});

// =====================================
// UPGRADE MESIN
// =====================================

function updateUpgradeDisplay() {

  const levelElement = $("machineLevel");
  const rateElement = $("machineRate");
  const costElement = $("upgradeCost");
  const button = $("upgradeButton");
  const message = $("upgradeMessage");

  if (levelElement) {
    levelElement.textContent =
      "Level " + machineLevel;
  }

  if (rateElement) {
    rateElement.textContent =
      getMiningRate() + " CMC/jam";
  }

  const cost = getUpgradeCost();

  if (costElement) {
    costElement.textContent =
      cost ? cost + " CMC" : "LEVEL MAKSIMUM";
  }

  if (button) {
    button.disabled =
      !currentUser ||
      machineLevel >= 5 ||
      coins < cost;
  }

  if (message) {
    message.textContent =
      machineLevel >= 5
        ? "Mesin mencapai level maksimum!"
        : "Saldo: " + coins.toFixed(4) + " CMC";
  }
}

$("upgradeButton")?.addEventListener("click", async () => {

  if (!currentUser) return;

  if (machineLevel >= 5) return;

  const uid = currentUser.uid;

  const nextLevel = machineLevel + 1;
  const cost = getUpgradeCost();

  try {

    await runTransaction(db, async transaction => {

      const ref = doc(db, "users", uid);
      const snapshot = await transaction.get(ref);

      if (!snapshot.exists()) {
        throw new Error("Data akun tidak ditemukan.");
      }

      const data = snapshot.data();

      if ((Number(data.coins) || 0) < cost) {
        throw new Error("Saldo CMC tidak mencukupi.");
      }

      if ((Number(data.machineLevel) || 1) !== machineLevel) {
        throw new Error("Data level berubah. Muat ulang akun.");
      }

      transaction.update(ref, {
        coins: Number(data.coins) - cost,
        machineLevel: nextLevel,
        updatedAt: serverTimestamp()
      });

    });

    if (currentUser?.uid !== uid) return;

    coins -= cost;
    machineLevel = nextLevel;

    updateDashboard();

    alert("Upgrade berhasil! Mesin sekarang level " + nextLevel);

  } catch (error) {

    showError(error);
  }
});

// =====================================
// REGISTRASI
// =====================================

registerButton?.addEventListener("click", async () => {

  const name = displayNameInput?.value.trim() || "";
  const email = emailInput?.value.trim() || "";
  const password = passwordInput?.value || "";

  if (!name || !email || !password) {
    setMessage("Lengkapi semua data.");
    return;
  }

  if (password.length < 6) {
    setMessage("Password minimal 6 karakter.");
    return;
  }

  registerButton.disabled = true;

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
        email,
        displayName: name,
        coins: 0,
        totalMining: 0,
        reward: 0,
        lastCheckin: "",
        machineLevel: 1,
        miningStartedAt: null,
        miningRateAtStart: 1,
        createdAt: serverTimestamp()
      }
    );

    if (passwordInput) passwordInput.value = "";

    setMessage("Pendaftaran berhasil!");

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

  try {

    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    if (passwordInput) passwordInput.value = "";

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

onAuthStateChanged(auth, async user => {

  const generation = ++authGeneration;

  currentUser = user;

  clearMiningTimer();

  mining = false;
  startTime = 0;
  completionInProgress = false;

  if (user) {

    if (registerButton) registerButton.hidden = true;
    if (loginButton) loginButton.hidden = true;
    if (logoutButton) logoutButton.hidden = false;

    if (displayNameInput) displayNameInput.hidden = true;

    if (mineButton) mineButton.disabled = true;
    if (checkinButton) checkinButton.disabled = true;

    setMessage("Login sebagai: " + user.email);

    await loadUserStats(user.uid);

    if (generation !== authGeneration) return;

  } else {

    coins = 0;
    total = 0;
    reward = 0;
    lastCheckin = "";
    machineLevel = 1;

    if (registerButton) registerButton.hidden = false;
    if (loginButton) loginButton.hidden = false;
    if (logoutButton) logoutButton.hidden = true;

    if (displayNameInput) displayNameInput.hidden = false;

    stopMining("Belum login");

    updateDashboard();
    updateCheckinButton();

    setMessage("Silakan daftar atau login.");
  }
});

// =====================================
// NAVIGASI MENU
// =====================================

function scrollToSection(id) {

  const element = $(id);

  if (element) {
    element.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
}

function openFeature(name) {

  setMessage(
    "Fitur " + name + " sedang dalam pengembangan."
  );

  alert(
    "Fitur " + name + " akan segera tersedia."
  );
}

$("menuMining")?.addEventListener("click", () => {
  scrollToSection("miningSection");
});

$("menuUpgrade")?.addEventListener("click", () => {

  if ($("upgradeSection")) {
    scrollToSection("upgradeSection");
  } else {
    openFeature("Upgrade");
  }
});

$("menuMissions")?.addEventListener("click", () => {
  openFeature("Missions");
});

$("menuReferral")?.addEventListener("click", () => {
  openFeature("Referral");
});

$("menuPremium")?.addEventListener("click", () => {
  openFeature("Premium");
});

$("menuWallet")?.addEventListener("click", () => {
  openFeature("Wallet");
});

// =====================================
// NAVIGASI BAWAH
// =====================================

function setActiveNav(id) {

  document.querySelectorAll(".bottom-nav button")
    .forEach(button => {

      button.classList.toggle(
        "active",
        button.id === id
      );

    });
}

$("navHome")?.addEventListener("click", () => {

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });

  setActiveNav("navHome");
});

$("navMining")?.addEventListener("click", () => {

  scrollToSection("miningSection");
  setActiveNav("navMining");
});

$("navRewards")?.addEventListener("click", () => {

  scrollToSection("rewardsSection");
  setActiveNav("navRewards");
});

$("navProfile")?.addEventListener("click", () => {

  scrollToSection("authSection");
  setActiveNav("navProfile");
});


// =====================================
// HUBUNGKAN TOMBOL MINING
// =====================================

if (mineButton) {
  mineButton.addEventListener("click", startMining);
}

// =====================================
// INISIALISASI
// =====================================

updateDashboard();
updateCheckinButton();
updateUpgradeDisplay();

console.log("CryptoMine versi terbaru berhasil dimuat.");

