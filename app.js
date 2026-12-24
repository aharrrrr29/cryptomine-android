
const coinBalance = document.getElementById("coinBalance");
const rewardBalance = document.getElementById("rewardBalance");
const totalMining = document.getElementById("totalMining");
const miningStatus = document.getElementById("miningStatus");
const miningTimer = document.getElementById("miningTimer");
const miningProgress = document.getElementById("miningProgress");
const mineButton = document.getElementById("mineButton");
const checkinButton = document.getElementById("checkinButton");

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
  coinBalance.textContent = coins.toFixed(4);
  rewardBalance.textContent = "Rp" + reward.toLocaleString("id-ID");
  totalMining.textContent = total.toFixed(4) + " CMC";
}

function startMining() {
  if (mining) return;

  mining = true;
  startTime = Date.now();

  miningStatus.textContent = "Aktif";
  mineButton.textContent = "MINING AKTIF";
  mineButton.disabled = true;

  miningInterval = setInterval(() => {
    const elapsed = Date.now() - startTime;
    const progress = Math.min(elapsed / miningDuration * 100, 100);

    miningProgress.style.width = progress + "%";

    const remaining = Math.max(
      0,
      miningDuration - elapsed
    );

    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);

    miningTimer.textContent =
      "Sisa waktu: " + minutes + "m " + seconds + "s";

    if (elapsed >= miningDuration) {
      coins += miningRate;
      total += miningRate;

      clearInterval(miningInterval);
      mining = false;

      miningStatus.textContent = "Selesai";
      miningTimer.textContent = "Mining selesai! 1 CMC diperoleh.";
      mineButton.textContent = "MULAI MINING LAGI";
      mineButton.disabled = false;

      updateDashboard();
    }
  }, 1000);
}

mineButton.addEventListener("click", startMining);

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

updateDashboard();
