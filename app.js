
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
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

/* =====================================
   CRYPTOMINE CONFIGURATION
===================================== */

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

/* =====================================
   APP STATE
===================================== */

let currentUser = null;
let userData = null;
let miningInterval = null;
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

function getToday() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getMiningStartTime(value) {
  if (typeof value === "number") return value;

  if (value && typeof value.toMillis === "function") {
    return value.toMillis();
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  return 0;
}

function showError(error) {
  console.error("CryptoMine error:", error);

  const messages = {
    "auth/email-already-in-use": "Email sudah terdaftar.",
    "auth/invalid-email": "Format email tidak valid.",
    "auth/weak-password": "Password minimal 6 karakter.",
    "auth/invalid-credential": "Email atau password salah.",
    "auth/user-not-found": "Akun tidak ditemukan.",
    "auth/network-request-failed": "Periksa koneksi internet.",
    "permission-denied": "Akses Firestore ditolak. Periksa Rules dan App Check."
  };

  const code = error?.code || "";
  const message = messages[code] || error?.message || "Terjadi kesalahan.";

  setMessage("authMessage", message, true);
  setMessage("upgradeMessage", message, true);

  return message;
}

/* =====================================
   FIRESTORE REFERENCES
===================================== */

function userRef(uid = currentUser?.uid) {
  return doc(db, "users", uid);
}

function transactionRef(uid = currentUser?.uid) {
  return collection(db, "users", uid, "transactions");
}

/* =====================================
   CREATE USER PROFILE
===================================== */

async function createUserProfile(user, displayName = "") {
  const reference = userRef(user.uid);
  const snapshot = await getDoc(reference);

  if (snapshot.exists()) return snapshot.data();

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
   AUTHENTICATION
===================================== */

async function register() {
  if (isProcessing) return;

  const displayName = $("displayName")?.value.trim() || "";
  const email = $("email")?.value.trim() || "";
  const password = $("password")?.value || "";

  if (!displayName || !email || !password) {
    setMessage("authMessage", "Isi nama, email, dan password.", true);
    return;
  }

  if (password.length < 6) {
    setMessage("authMessage", "Password minimal 6 karakter.", true);
    return;
  }

  isProcessing = true;

  try {
    const result = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    await createUserProfile(result.user, displayName);

    setMessage("authMessage", "Registrasi berhasil.");
  } catch (error) {
    showError(error);
  } finally {
    isProcessing = false;
  }
}

async function login() {
  if (isProcessing) return;

  const email = $("email")?.value.trim() || "";
  const password = $("password")?.value || "";

  if (!email || !password) {
    setMessage("authMessage", "Masukkan email dan password.", true);
    return;
  }

  isProcessing = true;

  try {
    await signInWithEmailAndPassword(auth, email, password);
    setMessage("authMessage", "Login berhasil.");
  } catch (error) {
    showError(error);
  } finally {
    isProcessing = false;
  }
}

async function logout() {
  try {
    stopMiningTimer();
    await signOut(auth);
    currentUser = null;
    userData = null;

    if ($("authSection")) {
      $("authSection").style.display = "";
    }

    setMessage("authMessage", "Berhasil logout.");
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

    const snapshot = await getDoc(userRef());

    if (!snapshot.exists()) {
      throw new Error("Profil pengguna tidak ditemukan.");
    }

    userData = snapshot.data();

    renderDashboard();
    await loadTransactionHistory();

    const startTime = getMiningStartTime(userData.miningStartedAt);

    if (startTime > 0) {
      if (Date.now() - startTime >= MINING_DURATION) {
        await completeMining();
      } else {
        startMiningTimer();
      }
    } else {
      stopMiningTimer();
    }

  } catch (error) {
    showError(error);
  }
}

/* =====================================
   DASHBOARD
===================================== */

function renderDashboard() {
  if (!userData) return;

  const coins = Number(userData.coins || 0);
  const total = Number(userData.totalMining || 0);
  const reward = Number(userData.reward || 0);

  const level = Number(userData.machineLevel || 1);
  const rate = MACHINE_RATES[level] || 1;

  setText("coinBalance", formatCMC(coins));
  setText("totalMining", formatCMC(total));
  setText("rewardBalance", formatCMC(reward));

  setText("machineLevel", level);
  setText("machineRate", formatCMC(rate) + " CMC/jam");
  setText("miningSpeed", formatCMC(rate) + " CMC/jam");

  setText(
    "upgradeCost",
    level >= MAX_MACHINE_LEVEL
      ? "MAX LEVEL"
      : formatCMC(UPGRADE_COSTS[level]) + " CMC"
  );

  setText("profileName", userData.displayName || "CryptoMiner");
  setText("profileEmail", currentUser?.email || "");
  setText("profileUid", currentUser?.uid || "");

  const cost = UPGRADE_COSTS[level];

  if ($("upgradeButton")) {
    $("upgradeButton").disabled =
      level >= MAX_MACHINE_LEVEL ||
      Number(userData.miningStartedAt || 0) > 0 ||
      coins < cost;
  }

  updateMissionButtons();
  updateCheckinButton();
}

/* =====================================
   MINING
===================================== */

async function startMining() {
  if (!currentUser || isProcessing) return;

  isProcessing = true;

  try {
    const reference = userRef();

    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(reference);

      if (!snapshot.exists()) {
        throw new Error("Profil tidak ditemukan.");
      }

      const data = snapshot.data();

      if (getMiningStartTime(data.miningStartedAt) > 0) {
        throw new Error("Mining sedang berjalan.");
      }

      const level = Number(data.machineLevel || 1);
      const rate = MACHINE_RATES[level] || 1;

      transaction.update(reference, {
        miningStartedAt: Date.now(),
        miningRateAtStart: rate,
        updatedAt: serverTimestamp()
      });
    });

    await loadUserStats();

  } catch (error) {
    showError(error);
  } finally {
    isProcessing = false;
  }
}

function startMiningTimer() {
  stopMiningTimer();

  updateMiningDisplay();

  miningInterval = setInterval(() => {
    updateMiningDisplay();
  }, 1000);
}

function stopMiningTimer() {
  if (miningInterval) {
    clearInterval(miningInterval);
    miningInterval = null;
  }
}

function updateMiningDisplay() {
  if (!userData) return;

  const startTime = getMiningStartTime(userData.miningStartedAt);

  if (!startTime) {
    setText("miningStatus", "Belum mining");
    setText("miningTimer", "01:00:00");

    if ($("miningProgress")) {
      $("miningProgress").style.width = "0%";
    }

    if ($("mineButton")) {
      $("mineButton").textContent = "Mulai Mining";
    }

    return;
  }

  const elapsed = Math.max(0, Date.now() - startTime);
  const remaining = Math.max(0, MINING_DURATION - elapsed);

  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);

  const timer =
    String(hours).padStart(2, "0") + ":" +
    String(minutes).padStart(2, "0") + ":" +
    String(seconds).padStart(2, "0");

  const progress = Math.min(
    100,
    (elapsed / MINING_DURATION) * 100
  );

  setText("miningStatus", "Mining berjalan");
  setText("miningTimer", timer);

  if ($("miningProgress")) {
    $("miningProgress").style.width = progress + "%";
  }

  if ($("mineButton")) {
    $("mineButton").textContent = "Mining Berjalan";
  }

  if (remaining <= 0) {
    completeMining();
  }
}

async function completeMining() {
  if (!currentUser || isProcessing) return;

  const reference = userRef();
  const newTransaction = doc(transactionRef());

  isProcessing = true;

  try {
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(reference);

      if (!snapshot.exists()) {
        throw new Error("Profil tidak ditemukan.");
      }

      const data = snapshot.data();
      const startTime = getMiningStartTime(data.miningStartedAt);

      if (!startTime) return;

      if (Date.now() - startTime < MINING_DURATION) {
        return;
      }

      const rate = Number(data.miningRateAtStart || 1);
      const earned = rate;

      transaction.update(reference, {
        coins: Number(data.coins || 0) + earned,
        totalMining: Number(data.totalMining || 0) + earned,

        miningStartedAt: null,
        miningRateAtStart: null,

        miningMissionAvailableDate: getToday(),
        updatedAt: serverTimestamp()
      });

      transaction.set(newTransaction, {
        type: "mining",
        description: "Hadiah mining selesai",
        amount: earned,
        createdAt: serverTimestamp()
      });
    });

    stopMiningTimer();

    await loadUserStats();

  } catch (error) {
    showError(error);
  } finally {
    isProcessing = false;
  }
}

/* =====================================
   MACHINE UPGRADE
===================================== */

async function upgradeMachine() {
  if (!currentUser || isProcessing) return;

  isProcessing = true;

  const reference = userRef();
  const newTransaction = doc(transactionRef());

  try {
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(reference);

      if (!snapshot.exists()) {
        throw new Error("Profil tidak ditemukan.");
      }

      const data = snapshot.data();

      const level = Number(data.machineLevel || 1);
      const coins = Number(data.coins || 0);

      if (getMiningStartTime(data.miningStartedAt) > 0) {
        throw new Error("Selesaikan mining sebelum upgrade.");
      }

      if (level >= MAX_MACHINE_LEVEL) {
        throw new Error("Mesin sudah mencapai level maksimum.");
      }

      const cost = UPGRADE_COSTS[level];

      if (coins < cost) {
        throw new Error("Saldo CMC tidak mencukupi.");
      }

      transaction.update(reference, {
        coins: coins - cost,
        machineLevel: level + 1,
        updatedAt: serverTimestamp()
      });

      transaction.set(newTransaction, {
        type: "upgrade",
        description: "Upgrade mesin ke level " + (level + 1),
        amount: -cost,
        createdAt: serverTimestamp()
      });
    });

    setMessage("upgradeMessage", "Upgrade berhasil.");

    await loadUserStats();

  } catch (error) {
    showError(error);
  } finally {
    isProcessing = false;
  }
}

/* =====================================
   DAILY CHECK-IN
===================================== */

async function claimDailyReward() {
  if (!currentUser || isProcessing) return;

  isProcessing = true;

  const reference = userRef();
  const newTransaction = doc(transactionRef());

  try {
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(reference);

      if (!snapshot.exists()) {
        throw new Error("Profil tidak ditemukan.");
      }

      const data = snapshot.data();

      if (data.lastCheckin === getToday()) {
        throw new Error("Check-in hari ini sudah diklaim.");
      }

      transaction.update(reference, {
        coins: Number(data.coins || 0) + CHECKIN_REWARD,
        lastCheckin: getToday(),
        updatedAt: serverTimestamp()
      });

      transaction.set(newTransaction, {
        type: "checkin",
        description: "Hadiah check-in harian",
        amount: CHECKIN_REWARD,
        createdAt: serverTimestamp()
      });
    });

    await loadUserStats();

  } catch (error) {
    showError(error);
  } finally {
    isProcessing = false;
  }
}

function updateCheckinButton() {
  if (!$("checkinButton") || !userData) return;

  const claimed = userData.lastCheckin === getToday();

  $("checkinButton").disabled = claimed;
  $("checkinButton").textContent =
    claimed ? "Sudah Check-in" : "Check-in Harian";
}

/* =====================================
   MISSIONS
===================================== */

function updateMissionButtons() {
  if (!userData) return;

  const today = getToday();

  const loginClaimed =
    userData.loginMissionClaimedDate === today;

  const miningAvailable =
    userData.miningMissionAvailableDate === today;

  const miningClaimed =
    userData.miningMissionClaimedDate === today;

  if ($("loginMissionButton")) {
    $("loginMissionButton").disabled = loginClaimed;
    $("loginMissionButton").textContent =
      loginClaimed ? "Sudah Diklaim" : "Klaim Misi Login";
  }

  if ($("loginMissionStatus")) {
    $("loginMissionStatus").textContent =
      loginClaimed ? "Selesai" : "Belum diklaim";
  }

  if ($("miningMissionButton")) {
    $("miningMissionButton").disabled =
      !miningAvailable || miningClaimed;

    $("miningMissionButton").textContent =
      miningClaimed ? "Sudah Diklaim" :
      miningAvailable ? "Klaim Misi Mining" :
      "Selesaikan Mining";
  }

  if ($("miningMissionStatus")) {
    $("miningMissionStatus").textContent =
      miningClaimed ? "Selesai" :
      miningAvailable ? "Siap diklaim" :
      "Belum tersedia";
  }
}

async function claimMission(type) {
  if (!currentUser || isProcessing) return;

  if (type !== "login" && type !== "mining") return;

  isProcessing = true;

  const reference = userRef();
  const newTransaction = doc(transactionRef());

  try {
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(reference);

      if (!snapshot.exists()) {
        throw new Error("Profil tidak ditemukan.");
      }

      const data = snapshot.data();
      const today = getToday();

      let field;
      let reward;
      let description;

      if (type === "login") {
        field = "loginMissionClaimedDate";
        reward = LOGIN_MISSION_REWARD;
        description = "Hadiah misi login";
      } else {
        field = "miningMissionClaimedDate";
        reward = MINING_MISSION_REWARD;
        description = "Hadiah misi mining";

        if (data.miningMissionAvailableDate !== today) {
          throw new Error("Misi mining belum tersedia.");
        }
      }

      if (data[field] === today) {
        throw new Error("Misi ini sudah diklaim hari ini.");
      }

      transaction.update(reference, {
        coins: Number(data.coins || 0) + reward,
        [field]: today,
        updatedAt: serverTimestamp()
      });

      transaction.set(newTransaction, {
        type: "mission",
        description,
        amount: reward,
        createdAt: serverTimestamp()
      });
    });

    await loadUserStats();

  } catch (error) {
    showError(error);
  } finally {
    isProcessing = false;
  }
}

/* =====================================
   TRANSACTION HISTORY
===================================== */

async function loadTransactionHistory() {
  if (!currentUser) return;

  const container = $("transactionHistoryList");
  if (!container) return;

  try {
    const historyQuery = query(
      transactionRef(),
      orderBy("createdAt", "desc"),
      limit(20)
    );

    const snapshot = await getDocs(historyQuery);

    container.replaceChildren();

    if (snapshot.empty) {
      const empty = document.createElement("p");
      empty.textContent = "Belum ada riwayat transaksi.";
      container.appendChild(empty);
      return;
    }

    snapshot.forEach((item) => {
      const data = item.data();

      const row = document.createElement("div");
      row.className = "transaction-item";

      const title = document.createElement("span");
      title.textContent = data.description || data.type || "Transaksi";

      const amount = document.createElement("span");
      const value = Number(data.amount || 0);

      amount.textContent =
        (value > 0 ? "+" : "") + formatCMC(value) + " CMC";

      row.append(title, amount);

      const date = document.createElement("small");

      if (data.createdAt?.toDate) {
        date.textContent = data.createdAt.toDate().toLocaleString("id-ID");
      } else {
        date.textContent = "Waktu tidak tersedia";
      }

      row.appendChild(date);
      container.appendChild(row);
    });

  } catch (error) {
    console.error("Riwayat transaksi gagal dimuat:", error);
    container.textContent = "Riwayat transaksi gagal dimuat.";
  }
}

/* =====================================
   AUTH STATE
===================================== */

onAuthStateChanged(auth, async (user) => {
  stopMiningTimer();

  currentUser = user;
  userData = null;

  if (user) {
    if ($("authSection")) {
      $("authSection").style.display = "none";
    }

    await loadUserStats();
  } else {
    if ($("authSection")) {
      $("authSection").style.display = "";
    }

    setText("coinBalance", "0.00");
    setText("totalMining", "0.00");
    setText("rewardBalance", "0.00");
    setText("miningStatus", "Belum login");
    setText("miningTimer", "01:00:00");

    if ($("transactionHistoryList")) {
      $("transactionHistoryList").textContent =
        "Login untuk melihat riwayat transaksi.";
    }
  }
});

/* =====================================
   BUTTON EVENTS
===================================== */

$("registerButton")?.addEventListener("click", register);

$("loginButton")?.addEventListener("click", login);

$("logoutButton")?.addEventListener("click", logout);

$("mineButton")?.addEventListener("click", () => {
  if (!userData) return;

  if (getMiningStartTime(userData.miningStartedAt) > 0) {
    return;
  }

  startMining();
});

$("upgradeButton")?.addEventListener("click", upgradeMachine);

$("checkinButton")?.addEventListener("click", claimDailyReward);

$("loginMissionButton")?.addEventListener("click", () => {
  claimMission("login");
});

$("miningMissionButton")?.addEventListener("click", () => {
  claimMission("mining");
});

console.log("CryptoMine Firebase app berhasil dimuat.");
