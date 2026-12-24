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

// ========================================
// 1. ELEMENT HTML
// ========================================

const el = (id) => document.getElementById(id);

const coinBalance = el("coinBalance");
const rewardBalance = el("rewardBalance");
const totalMining = el("totalMining");

const miningStatus = el("miningStatus");
const miningTimer = el("miningTimer");
const miningProgress = el("miningProgress");
const miningSpeed = el("miningSpeed");

const mineButton = el("mineButton");
const checkinButton = el("checkinButton");

const registerButton = el("registerButton");
const loginButton = el("loginButton");
const logoutButton = el("logoutButton");

const displayNameInput = el("displayName");
const emailInput = el("email");
const passwordInput = el("password");

const authMessage = el("authMessage");

// ========================================
// 2. KONFIGURASI
// ========================================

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

// ========================================
// 3. DATA GAME
// ========================================

let currentUser = null;

let coins = 0;
let total = 0;
let reward = 0;

let machineLevel = 1;

let lastCheckin = "";

let mining = false;
let startTime = 0;

let miningRateAtStart = 1;

let miningInterval = null;
let completionInProgress = false;

// ========================================
// 4. FUNGSI DASAR
// ========================================

function setMessage(message) {
  if (authMessage) {
    authMessage.textContent = message;
  }
}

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
    "Kesalahan: " + (error?.message || "Tidak diketahui.")
  );
}

// ========================================
// 5. UPDATE DASHBOARD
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
// 6. UPDATE UPGRADE
// ========================================

function updateUpgradeDisplay() {

  const levelElement = el("machineLevel");
  const rateElement = el("machineRate");
  const costElement = el("upgradeCost");

  const button = el("upgradeButton");
  const message = el("upgradeMessage");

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
      cost > 0 ? cost + " CMC" : "LEVEL MAKSIMUM";
  }

  if (button) {
    button.disabled =
      !currentUser ||
      machineLevel >= 5 ||
      mining;

    button.textContent =
      machineLevel >= 5
        ? "LEVEL MAKSIMUM"
        : "🚀 UPGRADE SEKARANG";
  }

  if (message) {
    message.textContent =
      "Saldo Anda: " + coins.toFixed(4) + " CMC";
  }
}

// ========================================
// 7. SIMPAN DATA FIRESTORE
// ========================================

async function saveUserData(extra = {}) {

  if (!currentUser) {
    return false;
  }

  try {

    await setDoc(
      doc(db, "users", currentUser.uid),
      {
        uid: currentUser.uid,
        email: currentUser.email || "",
        coins: coins,
        totalMining: total,
        reward: reward,
        machineLevel: machineLevel,
        lastCheckin: lastCheckin,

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

// ========================================
// 8. STOP MINING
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
    mineButton.textContent =
      "⚡ MULAI MINING";
  }

  updateUpgradeDisplay();
}

// ========================================
// 9. TAMPILAN TIMER
// ========================================

function updateMiningDisplay() {

  if (!mining || !startTime) {
    return;
  }

  const elapsed = Math.max(
    0,
    Date.now() - startTime
  );

  const remaining = Math.max(
    0,
    MINING_DURATION - elapsed
  );

  const progress = Math.min(
    100,
    (elapsed / MINING_DURATION) * 100
  );

  const minutes = Math.floor(
    remaining / 60000
  );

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

// ========================================
// 10. SELESAIKAN MINING
// ========================================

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
  const oldCoins = coins;
  const oldTotal = total;

  const earned = miningRateAtStart;

  clearMiningTimer();

  coins += earned;
  total += earned;

  mining = false;
  startTime = 0;

  updateDashboard();

  if (miningStatus) {
    miningStatus.textContent = "Menyimpan hasil...";
  }

  if (miningTimer) {
    miningTimer.textContent =
      "Mining selesai! Menyimpan hasil...";
  }

  try {

    await setDoc(
      doc(db, "users", user.uid),
      {
        coins: coins,
        totalMining: total,
        reward: reward,
        machineLevel: machineLevel,

        miningStartedAt: null,
        miningRateAtStart: null,

        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    if (currentUser?.uid !== user.uid) {
      return;
    }

    if (miningProgress) {
      miningProgress.style.width = "100%";
    }

    if (miningStatus) {
      miningStatus.textContent = "Selesai";
    }

    if (miningTimer) {
      miningTimer.textContent =
        `Berhasil mendapatkan ${earned} CMC!`;
    }

    if (mineButton) {
      mineButton.disabled = false;
      mineButton.textContent =
        "MULAI MINING LAGI";
    }

    setMessage(
      `Mining selesai! Mendapatkan ${earned} CMC.`
    );

  } catch (error) {

    coins = oldCoins;
    total = oldTotal;

    updateDashboard();

    if (miningStatus) {
      miningStatus.textContent =
        "Gagal menyimpan hasil";
    }

    if (miningTimer) {
      miningTimer.textContent =
        "Gagal menyimpan. Periksa koneksi internet.";
    }

    if (mineButton) {
      mineButton.disabled = false;
      mineButton.textContent =
        "COBA LAGI";
    }

    showError(error);

  } finally {

    completionInProgress = false;

  }

}

// ========================================
// 11. JALANKAN TIMER
// ========================================

function runMiningTimer() {

  clearMiningTimer();

  mining = true;

  updateMiningDisplay();

  miningInterval = setInterval(() => {

    if (!mining) {
      return;
    }

    if (
      Date.now() - startTime >= MINING_DURATION
    ) {

      completeMining();

    } else {

      updateMiningDisplay();

    }

  }, 1000);

}

// ========================================
// 12. MULAI MINING
// ========================================

async function startMining() {

  console.log("Tombol mining diklik!");

  if (!currentUser) {

    setMessage("Silakan login terlebih dahulu.");

    alert("Silakan login terlebih dahulu!");

    return;
  }

  if (mining || completionInProgress) {
    return;
  }

  const user = currentUser;

  const startedAt = Date.now();

  const rate = getMiningRate();

  mineButton.disabled = true;

  mineButton.textContent =
    "MENGHUBUNGKAN...";

  setMessage("Sedang memulai mining...");

  try {

    const saved = await saveUserData({
      miningStartedAt: startedAt,
      miningRateAtStart: rate
    });

    if (!saved) {

      mineButton.disabled = false;

      mineButton.textContent =
        "⚡ MULAI MINING";

      return;
    }

    if (currentUser?.uid !== user.uid) {
      return;
    }

    startTime = startedAt;

    miningRateAtStart = rate;

    runMiningTimer();

    setMessage("Mining berhasil dimulai!");

  } catch (error) {

    showError(error);

    mineButton.disabled = false;

    mineButton.textContent =
      "⚡ MULAI MINING";

  }

}

// ========================================
// 13. LOAD DATA PENGGUNA
// ========================================

async function loadUserStats(uid) {

  stopMining("Memuat data...");

  const user = currentUser;

  try {

    const userRef = doc(db, "users", uid);

    const snapshot = await getDoc(userRef);

    if (currentUser?.uid !== uid) {
      return;
    }

    if (snapshot.exists()) {

      const data = snapshot.data();

      coins = Number(data.coins) || 0;

      total = Number(data.totalMining) || 0;

      reward = Number(data.reward) || 0;

      machineLevel = Math.min(
        5,
        Math.max(1, Number(data.machineLevel) || 1)
      );

      lastCheckin =
        typeof data.lastCheckin === "string"
          ? data.lastCheckin
          : "";

      const savedStart =
        Number(data.miningStartedAt) || 0;

      miningRateAtStart =
        Number(data.miningRateAtStart) ||
        getMiningRate();

      updateDashboard();

      if (savedStart > 0) {

        startTime = savedStart;

        mining = true;

        if (
          Date.now() - startTime >= MINING_DURATION
        ) {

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
      machineLevel = 1;
      lastCheckin = "";

      await setDoc(userRef, {

        uid: uid,

        email: user.email || "",

        displayName: user.displayName || "",

        coins: 0,

        totalMining: 0,

        reward: 0,

        machineLevel: 1,

        lastCheckin: "",

        miningStartedAt: null,

        miningRateAtStart: null,

        createdAt: serverTimestamp()

      });

      if (currentUser?.uid !== uid) {
        return;
      }

      stopMining("Idle");

      updateDashboard();

    }

    if (checkinButton) {

      checkinButton.disabled =
        lastCheckin === getToday();

      checkinButton.textContent =
        lastCheckin === getToday()
          ? "Sudah Klaim"
          : "Klaim";

    }

    updateUpgradeDisplay();

  } catch (error) {

    showError(error);

    stopMining("Gagal memuat data");

  }

}

// ========================================
// 14. TOMBOL MULAI MINING
// ========================================

if (mineButton) {

  mineButton.addEventListener(
    "click",
    startMining
  );

  console.log(
    "Tombol mining berhasil dipasang."
  );

} else {

  console.error(
    "ERROR: mineButton tidak ditemukan di HTML!"
  );

}

// ========================================
// 15. DAILY CHECK-IN
// ========================================

checkinButton?.addEventListener(
  "click",
  async () => {

    if (!currentUser) {

      alert("Silakan login terlebih dahulu!");

      return;
    }

    if (lastCheckin === getToday()) {

      alert("Anda sudah check-in hari ini!");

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

    setMessage("Daily Check-in berhasil! +0.1 CMC");

    alert("Selamat! Anda mendapatkan 0.1 CMC.");

  }
);

// ========================================
// 16. UPGRADE MESIN
// ========================================

el("upgradeButton")?.addEventListener(
  "click",
  async () => {

    if (!currentUser) {

      alert("Silakan login terlebih dahulu!");

      return;
    }

    if (mining) {

      alert("Selesaikan mining sebelum upgrade.");

      return;
    }

    if (machineLevel >= 5) {

      alert("Mesin sudah mencapai level maksimum!");

      return;
    }

    const cost = getUpgradeCost();

    if (coins < cost) {

      alert(
        "Saldo tidak cukup! Dibutuhkan " +
        cost + " CMC."
      );

      return;
    }

    const oldCoins = coins;
    const oldLevel = machineLevel;

    const button = el("upgradeButton");

    button.disabled = true;

    button.textContent = "MEMPROSES...";

    coins -= cost;

    machineLevel++;

    updateDashboard();

    const saved = await saveUserData();

    if (!saved) {

      coins = oldCoins;

      machineLevel = oldLevel;

      updateDashboard();

      return;
    }

    button.textContent = "🚀 UPGRADE SEKARANG";

    updateUpgradeDisplay();

    setMessage(
      "Upgrade berhasil! Mesin sekarang Level " +
      machineLevel
    );

    alert(
      "Upgrade berhasil! Selamat atas Level " +
      machineLevel + "!"
    );

  }
);

// ========================================
// 17. REGISTRASI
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

    if (!name || !email || !password) {

      setMessage(
        "Lengkapi nama, email, dan password."
      );

      return;
    }

    if (password.length < 6) {

      setMessage(
        "Password minimal 6 karakter."
      );

      return;
    }

    registerButton.disabled = true;

    setMessage("Membuat akun...");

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

          coins: 0,

          totalMining: 0,

          reward: 0,

          machineLevel: 1,

          lastCheckin: "",

          miningStartedAt: null,

          miningRateAtStart: null,

          createdAt: serverTimestamp()
        }
      );

      if (passwordInput) {
        passwordInput.value = "";
      }

      setMessage(
        "Pendaftaran berhasil! Selamat datang di CryptoMine."
      );

    } catch (error) {

      showError(error);

    } finally {

      registerButton.disabled = false;

    }

  }
);

// ========================================
// 18. LOGIN
// ========================================

loginButton?.addEventListener(
  "click",
  async () => {

    const email =
      emailInput?.value.trim() || "";

    const password =
      passwordInput?.value || "";

    if (!email || !password) {

      setMessage(
        "Masukkan email dan password."
      );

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
// 19. LOGOUT
// ========================================

logoutButton?.addEventListener(
  "click",
  async () => {

    logoutButton.disabled = true;

    try {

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

  }
);

// ========================================
// 20. STATUS LOGIN
// ========================================

onAuthStateChanged(auth, async (user) => {

  currentUser = user;

  if (user) {

    setMessage(
      "Login sebagai: " +
      (user.email || user.uid)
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

    if (mineButton) {
      mineButton.disabled = true;
    }

    if (checkinButton) {
      checkinButton.disabled = true;
    }

    if (el("welcomeName")) {
      el("welcomeName").textContent =
        "Halo, " + (user.displayName || "Miner") + "! 👋";
    }

    await loadUserStats(user.uid);

  } else {

    stopMining("Belum login");

    coins = 0;
    total = 0;
    reward = 0;
    machineLevel = 1;
    lastCheckin = "";

    updateDashboard();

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

    if (mineButton) {
      mineButton.disabled = true;
    }

    if (checkinButton) {
      checkinButton.disabled = true;
      checkinButton.textContent = "Klaim";
    }

    if (el("welcomeName")) {
      el("welcomeName").textContent = "Halo, Miner! 👋";
    }

  }

});

// ========================================
// 21. NAVIGASI
// ========================================

function scrollToSection(id) {

  const section = el(id);

  if (section) {

    section.scrollIntoView({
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

function setActiveNav(activeId) {

  document.querySelectorAll(
    ".bottom-nav button"
  ).forEach((button) => {

    button.classList.toggle(
      "active",
      button.id === activeId
    );

  });

}

el("menuMining")?.addEventListener(
  "click",
  () => scrollToSection("miningSection")
);

el("menuUpgrade")?.addEventListener(
  "click",
  () => scrollToSection("upgradeSection")
);

el("menuMissions")?.addEventListener(
  "click",
  () => openFeature("Missions")
);

el("menuReferral")?.addEventListener(
  "click",
  () => openFeature("Referral")
);

el("menuPremium")?.addEventListener(
  "click",
  () => openFeature("Premium")
);

el("menuWallet")?.addEventListener(
  "click",
  () => openFeature("Wallet")
);

// ========================================
// 22. BOTTOM NAVIGATION
// ========================================

el("navHome")?.addEventListener(
  "click",
  () => {

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

    setActiveNav("navHome");

  }
);

el("navMining")?.addEventListener(
  "click",
  () => {

    scrollToSection("miningSection");

    setActiveNav("navMining");

  }
);

el("navRewards")?.addEventListener(
  "click",
  () => {

    scrollToSection("rewardsSection");

    setActiveNav("navRewards");

  }
);

el("navProfile")?.addEventListener(
  "click",
  () => {

    scrollToSection("authSection");

    setActiveNav("navProfile");

  }
);

// ========================================
// 23. MULAI APLIKASI
// ========================================

updateDashboard();

updateUpgradeDisplay();

console.log(
  "CryptoMine berhasil dimuat!"
);

console.log(
  "Sistem Mining siap digunakan."
);
