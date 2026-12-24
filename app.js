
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

// ========================================
// 1. ELEMENT HTML
// ========================================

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
const referralInput = getElement("referralInput");

const registerButton = getElement("registerButton");
const loginButton = getElement("loginButton");
const logoutButton = getElement("logoutButton");

const authMessage = getElement("authMessage");

const loginMissionButton = getElement("loginMissionButton");
const miningMissionButton = getElement("miningMissionButton");

const loginMissionStatus = getElement("loginMissionStatus");
const miningMissionStatus = getElement("miningMissionStatus");

const referralCodeElement = getElement("referralCode");
const copyReferralButton = getElement("copyReferralButton");
const referralMessage = getElement("referralMessage");

// ========================================
// 2. KONFIGURASI
// ========================================

const MINING_DURATION = 60 * 60 * 1000;

const CHECKIN_REWARD = 0.1;
const LOGIN_MISSION_REWARD = 0.05;
const MINING_MISSION_REWARD = 0.2;
const REFERRAL_REWARD = 3;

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

const MAX_MACHINE_LEVEL = 5;

// ========================================
// 3. DATA PENGGUNA
// ========================================

let currentUser = null;

let coins = 0;
let total = 0;
let reward = 0;

let machineLevel = 1;
let miningRateAtStart = 1;

let lastCheckin = "";

let mining = false;
let startTime = 0;

let miningInterval = null;
let completionInProgress = false;

let loginMissionDate = "";
let miningMissionReadyDate = "";
let miningMissionClaimDate = "";

let currentReferralCode = "";

// ========================================
// 4. FUNGSI DASAR
// ========================================

function getMiningRate(level = machineLevel) {
  return MACHINE_RATES[level] || 1;
}

function getUpgradeCost(level = machineLevel) {
  return UPGRADE_COSTS[level] || 0;
}

function getToday() {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function setMessage(message) {
  if (authMessage) {
    authMessage.textContent = message;
  }
}

function showError(error) {
  console.error("CryptoMine Error:", error);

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
      "Akses Firestore ditolak. Periksa Rules.",

    "unavailable":
      "Server tidak tersedia. Coba lagi."
  };

  setMessage(
    messages[error?.code] ||
    error?.message ||
    "Terjadi kesalahan. Silakan coba lagi."
  );
}

// ========================================
// 5. DASHBOARD
// ========================================

function updateDashboard() {
  if (coinBalance) {
    coinBalance.textContent = coins.toFixed(4);
  }

  if (rewardBalance) {
    rewardBalance.textContent =
      reward.toFixed(4) + " CMC";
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

// ========================================
// 6. UPGRADE DISPLAY
// ========================================

function updateUpgradeDisplay() {
  const levelElement = getElement("machineLevel");
  const rateElement = getElement("machineRate");
  const costElement = getElement("upgradeCost");
  const button = getElement("upgradeButton");
  const message = getElement("upgradeMessage");

  const rate = getMiningRate();
  const cost = getUpgradeCost();

  if (levelElement) {
    levelElement.textContent =
      "Level " + machineLevel;
  }

  if (rateElement) {
    rateElement.textContent =
      rate + " CMC/jam";
  }

  if (costElement) {
    costElement.textContent =
      machineLevel >= MAX_MACHINE_LEVEL
        ? "LEVEL MAKSIMUM"
        : cost + " CMC";
  }

  if (button) {
    button.disabled =
      !currentUser ||
      mining ||
      machineLevel >= MAX_MACHINE_LEVEL;

    button.textContent =
      machineLevel >= MAX_MACHINE_LEVEL
        ? "LEVEL MAKSIMUM"
        : mining
          ? "TUNGGU MINING SELESAI"
          : "🚀 UPGRADE SEKARANG";
  }

  if (message) {
    message.textContent =
      "Saldo Anda: " + coins.toFixed(4) + " CMC";
  }
}

// ========================================
// 7. STOP MINING
// ========================================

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
    mineButton.textContent = "⚡ MULAI MINING";
  }

  updateUpgradeDisplay();
}

// ========================================
// 8. TIMER MINING
// ========================================

function updateMiningDisplay() {
  if (!mining || !startTime) return;

  const elapsed = Math.max(
    0,
    Date.now() - startTime
  );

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
    miningProgress.style.width =
      progress + "%";
  }

  if (miningTimer) {
    miningTimer.textContent =
      `Sisa waktu: ${minutes}m ${seconds}s`;
  }

  if (miningStatus) {
    miningStatus.textContent = "Aktif";
  }

  if (mineButton) {
    mineButton.disabled = true;
    mineButton.textContent = "MINING AKTIF";
  }

  updateUpgradeDisplay();
}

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

// ========================================
// 9. MISI MINING DISPLAY
// ========================================

function updateMissionDisplay() {
  const today = getToday();

  if (loginMissionButton) {
    const claimed = loginMissionDate === today;

    loginMissionButton.disabled =
      !currentUser || claimed;

    loginMissionButton.textContent =
      claimed ? "SUDAH DIKLAIM" : "KLAIM MISI";
  }

  if (loginMissionStatus) {
    loginMissionStatus.textContent =
      loginMissionDate === today
        ? "Misi login hari ini sudah diklaim."
        : "Hadiah tersedia: 0.0500 CMC";
  }

  if (miningMissionButton) {
    const ready = miningMissionReadyDate === today;
    const claimed = miningMissionClaimDate === today;

    miningMissionButton.disabled =
      !currentUser || !ready || claimed;

    miningMissionButton.textContent =
      claimed
        ? "SUDAH DIKLAIM"
        : ready
          ? "KLAIM MISI"
          : "BELUM SELESAI";
  }

  if (miningMissionStatus) {
    const ready = miningMissionReadyDate === today;
    const claimed = miningMissionClaimDate === today;

    miningMissionStatus.textContent =
      claimed
        ? "Hadiah misi hari ini sudah diklaim."
        : ready
          ? "Mining selesai! Hadiah siap diklaim."
          : "Selesaikan satu sesi mining terlebih dahulu.";
  }
}

// ========================================
// 10. MENYELESAIKAN MINING
// ========================================

async function completeMining() {
  if (
    !currentUser ||
    !mining ||
    completionInProgress
  ) {
    return;
  }

  completionInProgress = true;
  clearMiningTimer();

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);

  try {
    const result = await runTransaction(
      db,
      async (transaction) => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        const savedStart =
          Number(data.miningStartedAt) || 0;

        if (!savedStart) return null;

        if (Date.now() - savedStart < MINING_DURATION) {
          return null;
        }

        const earned =
          Number(data.miningRateAtStart) ||
          getMiningRate(Number(data.machineLevel) || 1);

        const newCoins =
          (Number(data.coins) || 0) + earned;

        const newTotal =
          (Number(data.totalMining) || 0) + earned;

        transaction.update(userRef, {
          coins: newCoins,
          totalMining: newTotal,
          miningStartedAt: null,
          miningRateAtStart: null,
          miningMissionReadyDate: getToday(),
          updatedAt: serverTimestamp()
        });

        return {
          coins: newCoins,
          total: newTotal,
          earned
        };
      }
    );

    if (currentUser?.uid !== user.uid) return;

    if (!result) {
      mining = false;
      startTime = 0;

      if (miningStatus) {
        miningStatus.textContent = "Idle";
      }

      if (miningTimer) {
        miningTimer.textContent =
          "Tidak ada mining yang perlu diselesaikan.";
      }

      if (mineButton) {
        mineButton.disabled = false;
        mineButton.textContent = "⚡ MULAI MINING";
      }

      return;
    }

    coins = result.coins;
    total = result.total;

    miningMissionReadyDate = getToday();

    mining = false;
    startTime = 0;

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

    updateDashboard();
    updateMissionDisplay();

    setMessage(
      `Mining selesai! Kamu mendapatkan ${result.earned} CMC.`
    );

  } catch (error) {
    console.error("Complete mining error:", error);

    mining = false;
    startTime = 0;

    if (miningStatus) {
      miningStatus.textContent = "Gagal menyimpan";
    }

    if (miningTimer) {
      miningTimer.textContent =
        "Gagal menyelesaikan mining. Muat ulang halaman.";
    }

    if (mineButton) {
      mineButton.disabled = false;
      mineButton.textContent = "COBA MUAT ULANG";
    }

    showError(error);

  } finally {
    completionInProgress = false;
    updateUpgradeDisplay();
  }
}

// ========================================
// 11. MULAI MINING
// ========================================

async function startMining() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  if (mining) return;

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);

  if (mineButton) {
    mineButton.disabled = true;
    mineButton.textContent = "MEMULAI...";
  }

  setMessage("Menyiapkan mining...");

  try {
    const result = await runTransaction(
      db,
      async (transaction) => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        const existingStart =
          Number(data.miningStartedAt) || 0;

        if (existingStart > 0) {
          if (
            Date.now() - existingStart >= MINING_DURATION
          ) {
            throw new Error(
              "Mining sebelumnya sudah selesai. Muat ulang halaman."
            );
          }

          return {
            startedAt: existingStart,
            rate:
              Number(data.miningRateAtStart) ||
              getMiningRate(Number(data.machineLevel) || 1)
          };
        }

        const level =
          Number(data.machineLevel) || 1;

        const rate = getMiningRate(level);
        const startedAt = Date.now();

        transaction.update(userRef, {
          miningStartedAt: startedAt,
          miningRateAtStart: rate,
          machineLevel: level,
          updatedAt: serverTimestamp()
        });

        return {
          startedAt,
          rate
        };
      }
    );

    if (currentUser?.uid !== user.uid) return;

    startTime = result.startedAt;
    miningRateAtStart = result.rate;

    runMiningTimer();

    setMessage("Mining berhasil dimulai!");

  } catch (error) {
    showError(error);

    if (currentUser?.uid === user.uid) {
      if (mineButton) {
        mineButton.disabled = false;
        mineButton.textContent = "⚡ MULAI MINING";
      }
    }
  }
}

mineButton?.addEventListener("click", startMining);

// ========================================
// 12. UPGRADE MACHINE
// ========================================

async function upgradeMachine() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  if (mining) {
    alert("Selesaikan mining sebelum upgrade!");
    return;
  }

  if (machineLevel >= MAX_MACHINE_LEVEL) {
    alert("Level mesin sudah maksimum!");
    return;
  }

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);
  const button = getElement("upgradeButton");

  if (button) {
    button.disabled = true;
    button.textContent = "MEMPROSES...";
  }

  try {
    const result = await runTransaction(
      db,
      async (transaction) => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        const currentCoins =
          Number(data.coins) || 0;

        const currentLevel =
          Number(data.machineLevel) || 1;

        if (Number(data.miningStartedAt) > 0) {
          throw new Error(
            "Selesaikan mining sebelum upgrade."
          );
        }

        if (currentLevel >= MAX_MACHINE_LEVEL) {
          throw new Error("Level sudah maksimum.");
        }

        const cost = getUpgradeCost(currentLevel);

        if (currentCoins < cost) {
          throw new Error(
            `Saldo tidak cukup. Dibutuhkan ${cost} CMC.`
          );
        }

        const newLevel = currentLevel + 1;
        const newCoins = currentCoins - cost;

        transaction.update(userRef, {
          coins: newCoins,
          machineLevel: newLevel,
          updatedAt: serverTimestamp()
        });

        return {
          coins: newCoins,
          level: newLevel
        };
      }
    );

    if (currentUser?.uid !== user.uid) return;

    coins = result.coins;
    machineLevel = result.level;

    updateDashboard();

    setMessage(
      "Upgrade berhasil! Mesin sekarang Level " +
      machineLevel
    );

    alert(
      `Selamat! Mesin berhasil diupgrade ke Level ${machineLevel}.`
    );

  } catch (error) {
    showError(error);
    alert(error.message || "Upgrade gagal.");

  } finally {
    updateUpgradeDisplay();
  }
}

getElement("upgradeButton")?.addEventListener(
  "click",
  upgradeMachine
);

// ========================================
// 13. DAILY CHECK-IN
// ========================================

async function claimDailyReward() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);
  const today = getToday();

  if (checkinButton) {
    checkinButton.disabled = true;
  }

  try {
    const result = await runTransaction(
      db,
      async (transaction) => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        if (data.lastCheckin === today) {
          throw new Error("Kamu sudah check-in hari ini!");
        }

        const newCoins =
          (Number(data.coins) || 0) + CHECKIN_REWARD;

        transaction.update(userRef, {
          coins: newCoins,
          lastCheckin: today,
          updatedAt: serverTimestamp()
        });

        return newCoins;
      }
    );

    if (currentUser?.uid !== user.uid) return;

    coins = result;
    lastCheckin = today;

    updateDashboard();

    if (checkinButton) {
      checkinButton.textContent = "Sudah Klaim";
      checkinButton.disabled = true;
    }

    setMessage("Daily Check-in berhasil!");

    alert("Berhasil! Kamu mendapatkan 0.1 CMC.");

  } catch (error) {
    showError(error);

    if (checkinButton) {
      checkinButton.disabled =
        lastCheckin === today;
    }

  } finally {
    updateUpgradeDisplay();
  }
}

checkinButton?.addEventListener(
  "click",
  claimDailyReward
);

// ========================================
// 14. MISI LOGIN HARIAN
// ========================================

async function claimLoginMission() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);
  const today = getToday();

  if (loginMissionButton) {
    loginMissionButton.disabled = true;
  }

  try {
    const result = await runTransaction(
      db,
      async (transaction) => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        if (data.loginMissionDate === today) {
          throw new Error("Misi login sudah diklaim hari ini.");
        }

        const newCoins =
          (Number(data.coins) || 0) + LOGIN_MISSION_REWARD;

        transaction.update(userRef, {
          coins: newCoins,
          loginMissionDate: today,
          updatedAt: serverTimestamp()
        });

        return newCoins;
      }
    );

    if (currentUser?.uid !== user.uid) return;

    coins = result;
    loginMissionDate = today;

    updateDashboard();
    updateMissionDisplay();

    alert("Berhasil! Kamu mendapatkan 0.05 CMC.");

  } catch (error) {
    showError(error);
    updateMissionDisplay();
  }
}

loginMissionButton?.addEventListener(
  "click",
  claimLoginMission
);

// ========================================
// 15. MISI SELESAIKAN MINING
// ========================================

async function claimMiningMission() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);
  const today = getToday();

  if (miningMissionButton) {
    miningMissionButton.disabled = true;
  }

  try {
    const result = await runTransaction(
      db,
      async (transaction) => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        if (data.miningMissionReadyDate !== today) {
          throw new Error(
            "Selesaikan mining terlebih dahulu."
          );
        }

        if (data.miningMissionClaimDate === today) {
          throw new Error(
            "Hadiah misi mining sudah diklaim hari ini."
          );
        }

        const newCoins =
          (Number(data.coins) || 0) + MINING_MISSION_REWARD;

        transaction.update(userRef, {
          coins: newCoins,
          miningMissionClaimDate: today,
          updatedAt: serverTimestamp()
        });

        return newCoins;
      }
    );

    if (currentUser?.uid !== user.uid) return;

    coins = result;
    miningMissionClaimDate = today;

    updateDashboard();
    updateMissionDisplay();

    alert("Berhasil! Kamu mendapatkan 0.2 CMC.");

  } catch (error) {
    showError(error);
    updateMissionDisplay();
  }
}

miningMissionButton?.addEventListener(
  "click",
  claimMiningMission
);

// ========================================
// 16. REFERRAL CODE
// ========================================

function makeReferralCode(uid) {
  return "CMC" + uid.slice(0, 8).toUpperCase();
}

async function ensureReferralCode(user) {
  const userRef = doc(db, "users", user.uid);
  const userSnapshot = await getDoc(userRef);

  if (!userSnapshot.exists()) {
    throw new Error("Data pengguna tidak ditemukan.");
  }

  const data = userSnapshot.data();

  if (data.referralCode) {
    currentReferralCode = data.referralCode;
  } else {
    const code = makeReferralCode(user.uid);
    const codeRef = doc(db, "referralCodes", code);

    await runTransaction(db, async (transaction) => {
      const freshUser = await transaction.get(userRef);
      const freshCode = await transaction.get(codeRef);

      if (!freshUser.exists()) {
        throw new Error("Data pengguna tidak ditemukan.");
      }

      const freshData = freshUser.data();

      if (freshData.referralCode) {
        return;
      }

      if (freshCode.exists()) {
        throw new Error("Kode referral sudah digunakan.");
      }

      transaction.set(codeRef, {
        uid: user.uid,
        createdAt: serverTimestamp()
      });

      transaction.update(userRef, {
        referralCode: code,
        updatedAt: serverTimestamp()
      });
    });

    const updatedSnapshot = await getDoc(userRef);
    currentReferralCode =
      updatedSnapshot.data()?.referralCode || code;
  }

  if (referralCodeElement) {
    referralCodeElement.textContent = currentReferralCode;
  }

  if (copyReferralButton) {
    copyReferralButton.disabled = false;
  }

  if (referralMessage) {
    referralMessage.textContent =
      "Bagikan kode ini kepada teman Anda.";
  }
}

copyReferralButton?.addEventListener(
  "click",
  async () => {
    if (!currentReferralCode) {
      alert("Kode referral belum tersedia.");
      return;
    }

    try {
      await navigator.clipboard.writeText(
        currentReferralCode
      );

      if (referralMessage) {
        referralMessage.textContent =
          "Kode referral berhasil disalin!";
      }

    } catch (error) {
      console.error("Copy referral error:", error);

      if (referralMessage) {
        referralMessage.textContent =
          "Gagal menyalin. Silakan salin kode secara manual.";
      }
    }
  }
);

// ========================================
// 17. LOAD DATA PENGGUNA
// ========================================

async function loadUserStats(uid) {
  stopMining("Memuat data...");

  const user = currentUser;

  try {
    const userRef = doc(db, "users", uid);
    let snapshot = await getDoc(userRef);

    if (currentUser?.uid !== uid) return;

    if (!snapshot.exists()) {
      await setDoc(userRef, {
        uid,
        email: user.email || "",
        displayName: user.displayName || "",
        coins: 0,
        totalMining: 0,
        reward: 0,
        machineLevel: 1,
        lastCheckin: "",
        miningStartedAt: null,
        miningRateAtStart: null,
        loginMissionDate: "",
        miningMissionReadyDate: "",
        miningMissionClaimDate: "",
        createdAt: serverTimestamp()
      });

      snapshot = await getDoc(userRef);
    }

    if (currentUser?.uid !== uid) return;

    const data = snapshot.data();

    coins = Number(data.coins) || 0;
    total = Number(data.totalMining) || 0;
    reward = Number(data.reward) || 0;

    machineLevel = Math.min(
      MAX_MACHINE_LEVEL,
      Math.max(1, Number(data.machineLevel) || 1)
    );

    lastCheckin =
      typeof data.lastCheckin === "string"
        ? data.lastCheckin
        : "";

    loginMissionDate =
      data.loginMissionDate || "";

    miningMissionReadyDate =
      data.miningMissionReadyDate || "";

    miningMissionClaimDate =
      data.miningMissionClaimDate || "";

    startTime =
      Number(data.miningStartedAt) || 0;

    miningRateAtStart =
      Number(data.miningRateAtStart) ||
      getMiningRate(machineLevel);

    updateDashboard();
    updateMissionDisplay();

    // Periksa mining yang tersimpan.

    if (startTime > 0) {
      if (Date.now() - startTime >= MINING_DURATION) {
        mining = true;
        await completeMining();
      } else {
        runMiningTimer();
      }
    } else {
      stopMining("Idle");
    }

    if (currentUser?.uid !== uid) return;

    // Check-in harian.

    if (checkinButton) {
      const claimed = lastCheckin === getToday();

      checkinButton.disabled = claimed;
      checkinButton.textContent =
        claimed ? "Sudah Klaim" : "Klaim";
    }

    await ensureReferralCode(user);

    updateDashboard();
    updateMissionDisplay();

  } catch (error) {
    console.error("Load user error:", error);

    showError(error);
    stopMining("Gagal memuat data");
  }
}

// ========================================
// 18. REGISTRASI
// ========================================

registerButton?.addEventListener(
  "click",
  async () => {
    const name =
      displayNameInput?.value.trim() || "";

    const email =
      emailInput?.value.trim() || "";

    const password =
      passwordInput?.value || "";

    const enteredReferralCode =
      referralInput?.value.trim().toUpperCase() || "";

    if (!name || !email || !password) {
      setMessage(
        "Lengkapi nama, email, dan password."
      );
      return;
    }

    if (password.length < 6) {
      setMessage("Password minimal 6 karakter.");
      return;
    }

    registerButton.disabled = true;
    setMessage("Membuat akun...");

    try {
      let inviterUid = "";

      // Periksa kode referral jika diisi.

      if (enteredReferralCode) {
        const codeRef = doc(
          db,
          "referralCodes",
          enteredReferralCode
        );

        const codeSnapshot = await getDoc(codeRef);

        if (!codeSnapshot.exists()) {
          throw new Error("Kode referral tidak ditemukan.");
        }

        inviterUid = codeSnapshot.data().uid || "";

        if (!inviterUid) {
          throw new Error("Kode referral tidak valid.");
        }
      }

      const result =
        await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );

      const newUser = result.user;
      const userRef = doc(db, "users", newUser.uid);
      const ownCode = makeReferralCode(newUser.uid);
      const ownCodeRef = doc(db, "referralCodes", ownCode);

      await runTransaction(db, async (transaction) => {
        const codeSnapshot = await transaction.get(ownCodeRef);

        if (codeSnapshot.exists()) {
          throw new Error("Terjadi konflik kode referral.");
        }

        transaction.set(userRef, {
          uid: newUser.uid,
          email: newUser.email || email,
          displayName: name,
          coins: 0,
          totalMining: 0,
          reward: 0,
          machineLevel: 1,
          lastCheckin: "",
          miningStartedAt: null,
          miningRateAtStart: null,
          loginMissionDate: "",
          miningMissionReadyDate: "",
          miningMissionClaimDate: "",
          referralCode: ownCode,
          invitedBy: inviterUid || null,
          referralRewardStatus: inviterUid
            ? "pending"
            : null,
          createdAt: serverTimestamp()
        });

        transaction.set(ownCodeRef, {
          uid: newUser.uid,
          createdAt: serverTimestamp()
        });
      });

      if (passwordInput) {
        passwordInput.value = "";
      }

      if (referralInput) {
        referralInput.value = "";
      }

      setMessage(
        inviterUid
          ? "Pendaftaran berhasil! Referral tercatat dan menunggu validasi."
          : "Pendaftaran berhasil! Selamat datang di CryptoMine."
      );

    } catch (error) {
      showError(error);

    } finally {
      registerButton.disabled = false;
    }
  }
);

// ========================================
// 19. LOGIN
// ========================================

loginButton?.addEventListener(
  "click",
  async () => {
    const email =
      emailInput?.value.trim() || "";

    const password =
      passwordInput?.value || "";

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
  }
);

// ========================================
// 20. LOGOUT
// ========================================

logoutButton?.addEventListener(
  "click",
  async () => {
    logoutButton.disabled = true;

    try {
      clearMiningTimer();

      mining = false;
      startTime = 0;

      await signOut(auth);

      setMessage("Berhasil logout.");

    } catch (error) {
      showError(error);

    } finally {
      logoutButton.disabled = false;
    }
  }
);

// ========================================
// 21. STATUS LOGIN
// ========================================

onAuthStateChanged(auth, async (user) => {
  clearMiningTimer();

  mining = false;
  startTime = 0;
  completionInProgress = false;

  currentUser = user;

  if (user) {
    setMessage(
      "Login sebagai: " + (user.email || user.uid)
    );

    if (registerButton) {
      registerButton.hidden = true;
    }

    if (loginButton) {
      loginButton.hidden = true;
    }

    if (logoutButton) {
      logoutButton.hidden = false;
    }

    if (displayNameInput) {
      displayNameInput.hidden = true;
    }

    if (referralInput) {
      referralInput.hidden = true;
    }

    if (mineButton) {
      mineButton.disabled = true;
    }

    if (checkinButton) {
      checkinButton.disabled = true;
    }

    await loadUserStats(user.uid);

  } else {
    coins = 0;
    total = 0;
    reward = 0;

    machineLevel = 1;
    miningRateAtStart = 1;
    lastCheckin = "";

    loginMissionDate = "";
    miningMissionReadyDate = "";
    miningMissionClaimDate = "";

    currentReferralCode = "";

    stopMining("Belum login");

    updateDashboard();
    updateMissionDisplay();

    setMessage("Silakan daftar atau login.");

    if (registerButton) {
      registerButton.hidden = false;
    }

    if (loginButton) {
      loginButton.hidden = false;
    }

    if (logoutButton) {
      logoutButton.hidden = true;
    }

    if (displayNameInput) {
      displayNameInput.hidden = false;
    }

    if (referralInput) {
      referralInput.hidden = false;
    }

    if (checkinButton) {
      checkinButton.disabled = true;
      checkinButton.textContent = "Klaim";
    }

    if (referralCodeElement) {
      referralCodeElement.textContent =
        "Login untuk melihat kode";
    }

    if (copyReferralButton) {
      copyReferralButton.disabled = true;
    }

    if (referralMessage) {
      referralMessage.textContent =
        "Login untuk melihat kode referral.";
    }
  }
});

// ========================================
// 22. NAVIGASI MENU
// ========================================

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

getElement("menuMining")?.addEventListener(
  "click",
  () => scrollToSection("miningSection")
);

getElement("menuUpgrade")?.addEventListener(
  "click",
  () => scrollToSection("upgradeSection")
);

getElement("menuMissions")?.addEventListener(
  "click",
  () => scrollToSection("missionsSection")
);

getElement("menuReferral")?.addEventListener(
  "click",
  () => scrollToSection("referralSection")
);

getElement("menuPremium")?.addEventListener(
  "click",
  () => openFeature("Premium")
);

getElement("menuWallet")?.addEventListener(
  "click",
  () => openFeature("Wallet")
);

// ========================================
// 23. NAVIGASI BAWAH
// ========================================

function setActiveNav(activeId) {
  document
    .querySelectorAll(".bottom-nav button")
    .forEach((button) => {
      button.classList.toggle(
        "active",
        button.id === activeId
      );
    });
}

getElement("navHome")?.addEventListener(
  "click",
  () => {
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

    setActiveNav("navHome");
  }
);

getElement("navMining")?.addEventListener(
  "click",
  () => {
    scrollToSection("miningSection");
    setActiveNav("navMining");
  }
);

getElement("navRewards")?.addEventListener(
  "click",
  () => {
    scrollToSection("rewardsSection");
    setActiveNav("navRewards");
  }
);

getElement("navProfile")?.addEventListener(
  "click",
  () => {
    scrollToSection("authSection");
    setActiveNav("navProfile");
  }
);

// ========================================
// 24. MULAI APLIKASI
// ========================================

updateDashboard();
updateMissionDisplay();

stopMining("Memeriksa akun...");

console.log("CryptoMine berhasil dimuat.");
