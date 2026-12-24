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
  runTransaction,
  collection,
  query,
  orderBy,
  limit,
  getDocs
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// ==========================================
// 1. ELEMENT HTML
// ==========================================

const $ = id => document.getElementById(id);

const coinBalance = $("coinBalance");
const rewardBalance = $("rewardBalance");
const totalMining = $("totalMining");

const miningStatus = $("miningStatus");
const miningTimer = $("miningTimer");
const miningProgress = $("miningProgress");
const miningSpeed = $("miningSpeed");

const mineButton = $("mineButton");
const upgradeButton = $("upgradeButton");
const checkinButton = $("checkinButton");

const registerButton = $("registerButton");
const loginButton = $("loginButton");
const logoutButton = $("logoutButton");

const displayNameInput = $("displayName");
const emailInput = $("email");
const passwordInput = $("password");
const referralInput = $("referralInput");

const loginMissionButton = $("loginMissionButton");
const miningMissionButton = $("miningMissionButton");

const referralCodeElement = $("referralCode");
const copyReferralButton = $("copyReferralButton");

const transactionList = $("transactionHistoryList");

// ==========================================
// 2. KONFIGURASI
// ==========================================

const MINING_DURATION = 60 * 60 * 1000;

const CHECKIN_REWARD = 0.1;
const LOGIN_MISSION_REWARD = 0.05;
const MINING_MISSION_REWARD = 0.2;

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

// ==========================================
// 3. DATA PENGGUNA
// ==========================================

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
let authVersion = 0;

// ==========================================
// 4. FUNGSI DASAR
// ==========================================

function getMiningRate(level = machineLevel) {
  return MACHINE_RATES[level] || 1;
}

function getUpgradeCost(level = machineLevel) {
  return UPGRADE_COSTS[level] || 0;
}

function getToday() {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function setMessage(message) {
  const element = $("authMessage");
  if (element) element.textContent = message;
}

function setReferralMessage(message) {
  const element = $("referralMessage");
  if (element) element.textContent = message;
}

function showError(error) {
  console.error("CryptoMine Error:", error);

  const messages = {
    "auth/email-already-in-use": "Email sudah digunakan.",
    "auth/invalid-email": "Format email tidak valid.",
    "auth/weak-password": "Password minimal 6 karakter.",
    "auth/invalid-credential": "Email atau password salah.",
    "auth/network-request-failed": "Periksa koneksi internet.",
    "auth/operation-not-allowed": "Aktifkan Email/Password di Firebase.",
    "permission-denied": "Akses database ditolak. Periksa Firestore Rules.",
    "unavailable": "Server tidak tersedia. Coba lagi.",
    "failed-precondition": "Periksa konfigurasi database Firebase."
  };

  setMessage(
    messages[error?.code] ||
    error?.message ||
    "Terjadi kesalahan. Silakan coba lagi."
  );
}

function resetUserData() {
  coins = 0;
  total = 0;
  reward = 0;
  machineLevel = 1;
  miningRateAtStart = 1;
  lastCheckin = "";
  startTime = 0;
  mining = false;
  completionInProgress = false;

  if (miningInterval !== null) {
    clearInterval(miningInterval);
    miningInterval = null;
  }
}

// ==========================================
// 5. RIWAYAT TRANSAKSI
// ==========================================

async function loadTransactionHistory() {
  if (!currentUser || !transactionList) return;

  const user = currentUser;

  transactionList.replaceChildren();

  const loading = document.createElement("p");
  loading.textContent = "Memuat riwayat transaksi...";
  transactionList.appendChild(loading);

  try {
    const historyQuery = query(
      collection(db, "users", user.uid, "transactions"),
      orderBy("createdAt", "desc"),
      limit(30)
    );

    const snapshot = await getDocs(historyQuery);

    if (currentUser?.uid !== user.uid) return;

    transactionList.replaceChildren();

    if (snapshot.empty) {
      const empty = document.createElement("p");
      empty.textContent = "Belum ada riwayat transaksi.";
      transactionList.appendChild(empty);
      return;
    }

    snapshot.forEach(item => {
      const data = item.data();
      const amount = Number(data.amount) || 0;

      const row = document.createElement("div");
      row.className = "transaction-item";

      const info = document.createElement("div");
      info.className = "transaction-info";

      const description = document.createElement("strong");
      description.textContent = data.description || "Transaksi";

      const date = document.createElement("small");

      const timestamp = data.createdAt?.toDate
        ? data.createdAt.toDate()
        : null;

      date.textContent = timestamp
        ? timestamp.toLocaleString("id-ID")
        : "Waktu tidak tersedia";

      const value = document.createElement("span");

      value.className =
        "transaction-amount " +
        (amount >= 0 ? "positive" : "negative");

      value.textContent =
        (amount >= 0 ? "+" : "") +
        amount.toFixed(4) + " CMC";

      info.append(description, date);
      row.append(info, value);

      transactionList.appendChild(row);
    });

  } catch (error) {
    console.error("History error:", error);

    if (currentUser?.uid !== user.uid) return;

    transactionList.replaceChildren();

    const message = document.createElement("p");
    message.textContent = "Gagal memuat riwayat transaksi.";

    transactionList.appendChild(message);
  }
}

// ==========================================
// 6. PROFIL
// ==========================================

async function updateProfileDisplay() {
  if (!currentUser) return;

  const user = currentUser;

  try {
    const snapshot = await getDoc(
      doc(db, "users", user.uid)
    );

    if (!snapshot.exists()) return;
    if (currentUser?.uid !== user.uid) return;

    const data = snapshot.data();

    const name =
      data.displayName ||
      user.displayName ||
      user.email?.split("@")[0] ||
      "Miner";

    if ($("profileName")) {
      $("profileName").textContent = name;
    }

    if ($("profileEmail")) {
      $("profileEmail").textContent = user.email || "-";
    }

    if ($("profileUid")) {
      $("profileUid").textContent = user.uid;
    }

    if ($("welcomeName")) {
      $("welcomeName").textContent = "Halo, " + name + "! 👋";
    }

  } catch (error) {
    console.error("Profile error:", error);
  }
}

// ==========================================
// 7. DASHBOARD
// ==========================================

function updateDashboard() {
  if (coinBalance) {
    coinBalance.textContent = coins.toFixed(4);
  }

  if (rewardBalance) {
    rewardBalance.textContent = reward.toFixed(4) + " CMC";
  }

  if (totalMining) {
    totalMining.textContent = total.toFixed(4) + " CMC";
  }

  if (miningSpeed) {
    miningSpeed.textContent = getMiningRate() + " CMC/jam";
  }

  updateUpgradeDisplay();
  updateMachineLevelList();
}

function updateUpgradeDisplay() {
  if ($("machineLevel")) {
    $("machineLevel").textContent = "Level " + machineLevel;
  }

  if ($("machineRate")) {
    $("machineRate").textContent =
      getMiningRate() + " CMC/jam";
  }

  if ($("upgradeCost")) {
    $("upgradeCost").textContent =
      machineLevel >= MAX_MACHINE_LEVEL
        ? "LEVEL MAKSIMUM"
        : getUpgradeCost() + " CMC";
  }

  if (upgradeButton) {
    upgradeButton.disabled =
      !currentUser ||
      mining ||
      machineLevel >= MAX_MACHINE_LEVEL;

    upgradeButton.textContent =
      machineLevel >= MAX_MACHINE_LEVEL
        ? "LEVEL MAKSIMUM"
        : mining
          ? "TUNGGU MINING SELESAI"
          : "🚀 UPGRADE SEKARANG";
  }

  if ($("upgradeMessage")) {
    $("upgradeMessage").textContent =
      "Saldo Anda: " + coins.toFixed(4) + " CMC";
  }
}

// ==========================================
// 8. LEVEL MESIN
// ==========================================

function updateMachineLevelList() {
  const container = $("machineLevelList");

  if (!container) return;

  container.replaceChildren();

  for (let level = 1; level <= MAX_MACHINE_LEVEL; level++) {
    const card = document.createElement("div");
    card.className = "machine-level-item";

    const title = document.createElement("h4");
    title.textContent = "⚙️ Machine Level " + level;

    const rate = document.createElement("p");
    rate.textContent =
      "Kecepatan: " + getMiningRate(level) + " CMC/jam";

    const cost = document.createElement("p");

    cost.textContent = level === 1
      ? "Level awal"
      : "Biaya upgrade: " + getUpgradeCost(level - 1) + " CMC";

    const status = document.createElement("strong");

    if (level < machineLevel) {
      status.textContent = "✓ Level sebelumnya";
    } else if (level === machineLevel) {
      status.textContent = "★ LEVEL AKTIF";
    } else {
      status.textContent = "🔒 Belum terbuka";
    }

    card.append(title, rate, cost, status);
    container.appendChild(card);
  }
}

// ==========================================
// 9. TIMER MINING
// ==========================================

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
    mineButton.disabled = !currentUser;
    mineButton.textContent = "⚡ MULAI MINING";
  }

  updateUpgradeDisplay();
}

function updateMiningDisplay() {
  if (!mining || !startTime) return;

  const elapsed = Math.max(0, Date.now() - startTime);

  const remaining = Math.max(
    0,
    MINING_DURATION - elapsed
  );

  const progress = Math.min(
    100,
    elapsed / MINING_DURATION * 100
  );

  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);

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
    if (!mining || completionInProgress) return;

    if (Date.now() - startTime >= MINING_DURATION) {
      await completeMining();
    } else {
      updateMiningDisplay();
    }
  }, 1000);
}

// ==========================================
// 10. MENYELESAIKAN MINING
// ==========================================

async function completeMining() {
  if (!currentUser || !mining || completionInProgress) {
    return;
  }

  completionInProgress = true;
  clearMiningTimer();

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);

  try {
    const result = await runTransaction(
      db,
      async transaction => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();
        const savedStart = Number(data.miningStartedAt) || 0;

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
          miningMissionAvailableDate: getToday(),
          updatedAt: serverTimestamp()
        });

        const historyRef = doc(
          collection(db, "users", user.uid, "transactions")
        );

        transaction.set(historyRef, {
          type: "mining",
          description: "Hasil mining",
          amount: earned,
          createdAt: serverTimestamp()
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
      stopMining("Idle");
      return;
    }

    coins = result.coins;
    total = result.total;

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
        `Mining selesai! +${result.earned.toFixed(4)} CMC`;
    }

    if (mineButton) {
      mineButton.disabled = false;
      mineButton.textContent = "⚡ MULAI MINING LAGI";
    }

    updateDashboard();

    await updateMissionDisplay();
    await loadTransactionHistory();

    setMessage(
      `Mining selesai! Kamu mendapatkan ${result.earned.toFixed(4)} CMC.`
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
        "Gagal menyelesaikan mining. Periksa koneksi dan muat ulang.";
    }

    showError(error);

  } finally {
    completionInProgress = false;
    updateUpgradeDisplay();
  }
}

// ==========================================
// 11. MEMULAI MINING
// ==========================================

async function startMining() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  if (mining) return;

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);

  mineButton.disabled = true;
  mineButton.textContent = "MEMULAI...";

  try {
    const result = await runTransaction(
      db,
      async transaction => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();
        const existingStart = Number(data.miningStartedAt) || 0;

        if (existingStart > 0) {
          if (Date.now() - existingStart >= MINING_DURATION) {
            throw new Error(
              "Mining sebelumnya telah selesai. Muat ulang halaman."
            );
          }

          return {
            startedAt: existingStart,
            rate: Number(data.miningRateAtStart) ||
              getMiningRate(Number(data.machineLevel) || 1)
          };
        }

        const level = Number(data.machineLevel) || 1;
        const rate = getMiningRate(level);
        const startedAt = Date.now();

        transaction.update(userRef, {
          miningStartedAt: startedAt,
          miningRateAtStart: rate,
          machineLevel: level,
          updatedAt: serverTimestamp()
        });

        return { startedAt, rate };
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
      mineButton.disabled = false;
      mineButton.textContent = "⚡ MULAI MINING";
    }
  }
}

mineButton?.addEventListener("click", startMining);

// ==========================================
// 12. UPGRADE MESIN
// ==========================================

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

  upgradeButton.disabled = true;
  upgradeButton.textContent = "MEMPROSES...";

  try {
    const result = await runTransaction(
      db,
      async transaction => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        const currentCoins = Number(data.coins) || 0;
        const currentLevel = Number(data.machineLevel) || 1;

        if (Number(data.miningStartedAt) > 0) {
          throw new Error("Selesaikan mining sebelum upgrade.");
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

        const historyRef = doc(
          collection(db, "users", user.uid, "transactions")
        );

        transaction.set(historyRef, {
          type: "upgrade",
          description: "Upgrade mesin ke Level " + newLevel,
          amount: -cost,
          createdAt: serverTimestamp()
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
    await loadTransactionHistory();

    setMessage(
      "Upgrade berhasil! Mesin sekarang Level " + machineLevel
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

upgradeButton?.addEventListener("click", upgradeMachine);

// ==========================================
// 13. DAILY CHECK-IN
// ==========================================

async function claimDailyReward() {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);
  const today = getToday();

  checkinButton.disabled = true;

  try {
    const result = await runTransaction(
      db,
      async transaction => {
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

        const historyRef = doc(
          collection(db, "users", user.uid, "transactions")
        );

        transaction.set(historyRef, {
          type: "checkin",
          description: "Hadiah Daily Check-in",
          amount: CHECKIN_REWARD,
          createdAt: serverTimestamp()
        });

        return newCoins;
      }
    );

    if (currentUser?.uid !== user.uid) return;

    coins = result;
    lastCheckin = today;

    updateDashboard();
    updateCheckinDisplay();
    await loadTransactionHistory();

    setMessage("Daily Check-in berhasil!");
    alert("Berhasil! Kamu mendapatkan 0.1000 CMC.");

  } catch (error) {
    showError(error);
    updateCheckinDisplay();
  }
}

checkinButton?.addEventListener("click", claimDailyReward);

function updateCheckinDisplay() {
  if (!checkinButton) return;

  const claimed = lastCheckin === getToday();

  checkinButton.disabled = !currentUser || claimed;

  checkinButton.textContent =
    claimed ? "Sudah Klaim" : "Klaim";
}

// ==========================================
// 14. DAILY MISSIONS
// ==========================================

async function updateMissionDisplay() {
  if (!currentUser) {
    if (loginMissionButton) {
      loginMissionButton.disabled = true;
    }

    if (miningMissionButton) {
      miningMissionButton.disabled = true;
    }

    if ($("loginMissionStatus")) {
      $("loginMissionStatus").textContent =
        "Silakan login terlebih dahulu.";
    }

    if ($("miningMissionStatus")) {
      $("miningMissionStatus").textContent =
        "Silakan login terlebih dahulu.";
    }

    return;
  }

  const user = currentUser;

  try {
    const snapshot = await getDoc(
      doc(db, "users", user.uid)
    );

    if (!snapshot.exists()) return;
    if (currentUser?.uid !== user.uid) return;

    const data = snapshot.data();
    const today = getToday();

    const loginClaimed =
      data.loginMissionClaimedDate === today;

    const miningAvailable =
      data.miningMissionAvailableDate === today;

    const miningClaimed =
      data.miningMissionClaimedDate === today;

    if (loginMissionButton) {
      loginMissionButton.disabled = loginClaimed;

      loginMissionButton.textContent =
        loginClaimed ? "SUDAH DIKLAIM" : "KLAIM MISI";
    }

    if ($("loginMissionStatus")) {
      $("loginMissionStatus").textContent =
        loginClaimed
          ? "Misi login hari ini sudah selesai."
          : "Hadiah tersedia: 0.0500 CMC";
    }

    if (miningMissionButton) {
      miningMissionButton.disabled =
        !miningAvailable || miningClaimed;

      miningMissionButton.textContent =
        miningClaimed ? "SUDAH DIKLAIM" : "KLAIM MISI";
    }

    if ($("miningMissionStatus")) {
      $("miningMissionStatus").textContent =
        miningClaimed
          ? "Misi mining hari ini sudah diklaim."
          : miningAvailable
            ? "Misi selesai! Hadiah tersedia."
            : "Selesaikan mining terlebih dahulu.";
    }

  } catch (error) {
    console.error("Mission display error:", error);
  }
}

async function claimMission(type) {
  if (!currentUser) {
    alert("Silakan login terlebih dahulu!");
    return;
  }

  const user = currentUser;
  const userRef = doc(db, "users", user.uid);
  const today = getToday();

  const button =
    type === "login"
      ? loginMissionButton
      : miningMissionButton;

  if (!button) return;

  button.disabled = true;

  try {
    const result = await runTransaction(
      db,
      async transaction => {
        const snapshot = await transaction.get(userRef);

        if (!snapshot.exists()) {
          throw new Error("Data pengguna tidak ditemukan.");
        }

        const data = snapshot.data();

        let field;
        let amount;

        if (type === "login") {
          field = "loginMissionClaimedDate";
          amount = LOGIN_MISSION_REWARD;

          if (data[field] === today) {
            throw new Error("Misi login sudah diklaim.");
          }

        } else {
          field = "miningMissionClaimedDate";
          amount = MINING_MISSION_REWARD;

          if (data.miningMissionAvailableDate !== today) {
            throw new Error("Selesaikan mining terlebih dahulu.");
          }

          if (data[field] === today) {
            throw new Error("Misi mining sudah diklaim.");
          }
        }

        const newCoins =
          (Number(data.coins) || 0) + amount;

        transaction.update(userRef, {
          coins: newCoins,
          [field]: today,
          updatedAt: serverTimestamp()
        });

        const historyRef = doc(
          collection(db, "users", user.uid, "transactions")
        );

        transaction.set(historyRef, {
          type: "mission",
          description: type === "login"
            ? "Hadiah Misi Login"
            : "Hadiah Misi Mining",
          amount,
          createdAt: serverTimestamp()
        });

        return { coins: newCoins, amount };
      }
    );

    if (currentUser?.uid !== user.uid) return;

    coins = result.coins;

    updateDashboard();
    await updateMissionDisplay();
    await loadTransactionHistory();

    setMessage(
      `Misi berhasil diklaim! +${result.amount.toFixed(4)} CMC`
    );

    alert(
      `Selamat! Kamu mendapatkan ${result.amount.toFixed(4)} CMC.`
    );

  } catch (error) {
    showError(error);
    alert(error.message || "Gagal mengklaim misi.");

    await updateMissionDisplay();
  }
}

loginMissionButton?.addEventListener(
  "click",
  () => claimMission("login")
);

miningMissionButton?.addEventListener(
  "click",
  () => claimMission("mining")
);

// ==========================================
// 15. REFERRAL PROGRAM - DIPERBAIKI
// ==========================================

function generateReferralCode(uid) {
  return "CMC" + uid.substring(0, 8).toUpperCase();
}

async function setupReferral(user) {
  if (!user) return;

  if (referralCodeElement) {
    referralCodeElement.textContent = "Memuat kode...";
  }

  if (copyReferralButton) {
    copyReferralButton.disabled = true;
  }

  setReferralMessage("Menyiapkan kode referral...");

  try {
    const userRef = doc(db, "users", user.uid);
    const snapshot = await getDoc(userRef);

    if (!snapshot.exists()) {
      throw new Error("Data akun tidak ditemukan.");
    }

    const data = snapshot.data();

    let code = data.referralCode;

    if (!code) {
      code = generateReferralCode(user.uid);

      await setDoc(userRef, {
        referralCode: code,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    const referralRef = doc(db, "referralCodes", code);
    const referralSnapshot = await getDoc(referralRef);

    if (!referralSnapshot.exists()) {
      await setDoc(referralRef, {
        uid: user.uid,
        code: code,
        createdAt: serverTimestamp()
      });

    } else if (referralSnapshot.data().uid !== user.uid) {
      throw new Error("Kode referral digunakan akun lain.");
    }

    if (currentUser?.uid !== user.uid) return;

    if (referralCodeElement) {
      referralCodeElement.textContent = code;
    }

    if (copyReferralButton) {
      copyReferralButton.disabled = false;
    }

    setReferralMessage("Bagikan kode ini kepada teman Anda.");

    // Tidak melakukan query ke seluruh koleksi users.
    // Ini mencegah permission-denied pada Firestore.
    if ($("referralCount")) {
      $("referralCount").textContent =
        "Total teman yang diundang: belum tersedia";
    }

  } catch (error) {
    console.error("Referral error:", error);

    if (currentUser?.uid !== user.uid) return;

    if (referralCodeElement) {
      referralCodeElement.textContent = "Gagal memuat kode";
    }

    if (copyReferralButton) {
      copyReferralButton.disabled = true;
    }

    setReferralMessage(
      error.code === "permission-denied"
        ? "Akses referral ditolak. Periksa Firestore Rules."
        : error.message || "Gagal memuat kode referral."
    );
  }
}

async function copyReferralCode() {
  if (!currentUser) return;

  const code = referralCodeElement?.textContent || "";

  if (
    !code ||
    code.startsWith("Gagal") ||
    code.startsWith("Memuat") ||
    code.startsWith("Login")
  ) {
    setReferralMessage("Kode referral belum tersedia.");
    return;
  }

  try {
    await navigator.clipboard.writeText(code);

    setReferralMessage("Kode berhasil disalin: " + code);

  } catch (error) {
    console.error("Clipboard error:", error);

    setReferralMessage(
      "Salin kode secara manual: " + code
    );
  }
}

copyReferralButton?.addEventListener(
  "click",
  copyReferralCode
);

// ==========================================
// 16. REGISTRASI
// ==========================================

registerButton?.addEventListener("click", async () => {
  const name = displayNameInput?.value.trim() || "";
  const email = emailInput?.value.trim() || "";
  const password = passwordInput?.value || "";

  const enteredReferral =
    referralInput?.value.trim().toUpperCase() || "";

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
    let inviterUid = "";

    if (enteredReferral) {
      const referralSnapshot = await getDoc(
        doc(db, "referralCodes", enteredReferral)
      );

      if (!referralSnapshot.exists()) {
        throw new Error("Kode referral tidak ditemukan.");
      }

      inviterUid = referralSnapshot.data().uid || "";

      if (!inviterUid) {
        throw new Error("Pemilik referral tidak valid.");
      }
    }

    const result = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user = result.user;
    const code = generateReferralCode(user.uid);

    await setDoc(doc(db, "users", user.uid), {
      uid: user.uid,
      email: user.email,
      displayName: name,

      coins: 0,
      totalMining: 0,
      reward: 0,

      machineLevel: 1,
      lastCheckin: "",

      miningStartedAt: null,
      miningRateAtStart: null,

      referralCode: code,
      referredBy: inviterUid,

      loginMissionClaimedDate: "",
      miningMissionAvailableDate: "",
      miningMissionClaimedDate: "",

      createdAt: serverTimestamp()
    });

    await setDoc(doc(db, "referralCodes", code), {
      uid: user.uid,
      code: code,
      createdAt: serverTimestamp()
    });

    if (passwordInput) passwordInput.value = "";
    if (referralInput) referralInput.value = "";

    setMessage(
      "Pendaftaran berhasil! Selamat datang di CryptoMine."
    );

  } catch (error) {
    showError(error);
    console.error("Registration error:", error);

  } finally {
    registerButton.disabled = false;
  }
});

// ==========================================
// 17. LOGIN
// ==========================================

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
    await signInWithEmailAndPassword(auth, email, password);

    if (passwordInput) passwordInput.value = "";

    setMessage("Login berhasil!");

  } catch (error) {
    showError(error);

  } finally {
    loginButton.disabled = false;
  }
});

// ==========================================
// 18. LOGOUT
// ==========================================

logoutButton?.addEventListener("click", async () => {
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
});

// ==========================================
// 19. LOAD DATA PENGGUNA
// ==========================================

async function loadUserStats(uid) {
  stopMining("Memuat data...");

  const user = currentUser;

  try {
    const userRef = doc(db, "users", uid);
    const snapshot = await getDoc(userRef);

    if (currentUser?.uid !== uid) return;

    if (!snapshot.exists()) {
      const code = generateReferralCode(uid);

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

        referralCode: code,
        referredBy: "",

        loginMissionClaimedDate: "",
        miningMissionAvailableDate: "",
        miningMissionClaimedDate: "",

        createdAt: serverTimestamp()
      });

      if (currentUser?.uid !== uid) return;

      await setDoc(
        doc(db, "referralCodes", code),
        {
          uid,
          code,
          createdAt: serverTimestamp()
        }
      );

      coins = 0;
      total = 0;
      reward = 0;
      machineLevel = 1;
      lastCheckin = "";
      startTime = 0;

    } else {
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

      startTime = Number(data.miningStartedAt) || 0;

      miningRateAtStart =
        Number(data.miningRateAtStart) ||
        getMiningRate(machineLevel);
    }

    updateDashboard();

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

    updateCheckinDisplay();

    await updateMissionDisplay();
    await setupReferral(user);
    await updateProfileDisplay();
    await loadTransactionHistory();

    if (currentUser?.uid !== uid) return;

    updateDashboard();

  } catch (error) {
    console.error("Load user error:", error);

    showError(error);
    stopMining("Gagal memuat data");
  }
}

// ==========================================
// 20. STATUS LOGIN
// ==========================================

onAuthStateChanged(auth, async user => {
  const version = ++authVersion;

  clearMiningTimer();
  resetUserData();

  currentUser = user;

  if (user) {
    setMessage("Login sebagai: " + (user.email || user.uid));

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
    resetUserData();

    updateDashboard();
    stopMining("Belum login");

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

    if (referralCodeElement) {
      referralCodeElement.textContent =
        "Login untuk melihat kode";
    }

    if (copyReferralButton) {
      copyReferralButton.disabled = true;
    }

    setReferralMessage("Login untuk melihat kode referral.");

    if ($("referralCount")) {
      $("referralCount").textContent =
        "Total teman yang diundang: 0";
    }

    if (transactionList) {
      transactionList.replaceChildren();

      const empty = document.createElement("p");
      empty.textContent =
        "Login untuk melihat riwayat transaksi.";

      transactionList.appendChild(empty);
    }

    if ($("profileName")) $("profileName").textContent = "-";
    if ($("profileEmail")) $("profileEmail").textContent = "-";
    if ($("profileUid")) $("profileUid").textContent = "-";

    if ($("welcomeName")) {
      $("welcomeName").textContent = "Halo, Miner! 👋";
    }

    await updateMissionDisplay();
  }

  if (version !== authVersion) return;
});

// ==========================================
// 21. MENU UTAMA
// ==========================================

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
  alert("Fitur " + name + " sedang dalam pengembangan.");
}

$("menuMining")?.addEventListener(
  "click",
  () => scrollToSection("miningSection")
);

$("menuUpgrade")?.addEventListener(
  "click",
  () => scrollToSection("upgradeSection")
);

$("menuMissions")?.addEventListener(
  "click",
  () => scrollToSection("missionsSection")
);

$("menuReferral")?.addEventListener(
  "click",
  () => scrollToSection("referralSection")
);

$("menuPremium")?.addEventListener(
  "click",
  () => openFeature("Premium")
);

$("menuWallet")?.addEventListener(
  "click",
  () => openFeature("Wallet")
);

// ==========================================
// 22. NAVIGASI BAWAH
// ==========================================

function setActiveNav(activeId) {
  document.querySelectorAll(".bottom-nav button")
    .forEach(button => {
      button.classList.toggle(
        "active",
        button.id === activeId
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
  scrollToSection("profileSection");
  setActiveNav("navProfile");
});

// ==========================================
// 23. MULAI APLIKASI
// ==========================================

updateDashboard();
stopMining("Memeriksa akun...");

console.log("CryptoMine berhasil dimuat!");
