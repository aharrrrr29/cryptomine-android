import {
  auth,
  db
} from "./firebase.js";

import {
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

// ===============================
// CRYPTOMINE REFERRAL SYSTEM
// ===============================

const referralCode = document.getElementById("referralCode");
const referralLink = document.getElementById("referralLink");
const referralCount = document.getElementById("referralCount");
const referralList = document.getElementById("referralList");
const copyReferralButton = document.getElementById("copyReferralButton");

// Tampilkan pesan
function referralMessage(message) {
  console.log("[CryptoMine Referral]", message);
}

// Membuat link referral
function createReferralLink(uid) {
  return `${window.location.origin}${window.location.pathname}?ref=${encodeURIComponent(uid)}`;
}

// Memuat data referral pengguna
async function loadReferral(user) {
  if (!user) return;

  try {
    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      referralMessage("Profil pengguna belum ditemukan.");
      return;
    }

    // UID digunakan sebagai kode referral unik
    const code = user.uid;
    const link = createReferralLink(code);

    if (referralCode) referralCode.textContent = code;
    if (referralLink) referralLink.value = link;

    // Ambil daftar pengguna yang bergabung melalui referral
    const referralQuery = query(
      collection(db, "referrals"),
      where("referrerUid", "==", user.uid)
    );

    const snapshot = await getDocs(referralQuery);

    if (referralCount) {
      referralCount.textContent = snapshot.size;
    }

    if (referralList) {
      referralList.innerHTML = "";

      if (snapshot.empty) {
        referralList.textContent = "Belum ada teman yang bergabung.";
      } else {
        snapshot.forEach((item) => {
          const data = item.data();
          const div = document.createElement("div");

          div.textContent =
            data.displayName || "Pengguna CryptoMine";

          referralList.appendChild(div);
        });
      }
    }

    referralMessage("Referral berhasil dimuat.");

  } catch (error) {
    console.error("Gagal memuat referral:", error);
    referralMessage("Gagal memuat referral: " + error.message);
  }
}

// Menyimpan referral setelah registrasi berhasil
export async function saveReferralForNewUser(newUser) {
  try {
    const code = new URLSearchParams(window.location.search).get("ref");

    if (!code || code === newUser.uid) return;

    // Pastikan akun pemberi referral benar-benar ada
    const referrerRef = doc(db, "users", code);
    const referrerSnap = await getDoc(referrerRef);

    if (!referrerSnap.exists()) {
      referralMessage("Kode referral tidak ditemukan.");
      return;
    }

    // Pastikan pengguna baru sudah memiliki profil
    const newUserRef = doc(db, "users", newUser.uid);
    const newUserSnap = await getDoc(newUserRef);

    if (!newUserSnap.exists()) {
      throw new Error("Profil pengguna baru belum tersedia.");
    }

    // Satu akun hanya boleh memiliki satu pemberi referral
    const referralRef = doc(db, "referrals", newUser.uid);
    const referralSnap = await getDoc(referralRef);

    if (referralSnap.exists()) return;

    await setDoc(referralRef, {
      referredUid: newUser.uid,
      referrerUid: code,
      displayName: newUserSnap.data().displayName || "Pengguna",
      createdAt: serverTimestamp()
    });

    referralMessage("Referral berhasil disimpan.");

  } catch (error) {
    console.error("Gagal menyimpan referral:", error);
  }
}

// Tombol salin link
if (copyReferralButton) {
  copyReferralButton.addEventListener("click", async () => {
    try {
      if (!referralLink || !referralLink.value) {
        throw new Error("Link referral belum tersedia.");
      }

      await navigator.clipboard.writeText(referralLink.value);
      alert("Link referral berhasil disalin!");

    } catch (error) {
      alert("Gagal menyalin link: " + error.message);
    }
  });
}

// Pantau status login
onAuthStateChanged(auth, (user) => {
  if (user) {
    loadReferral(user);
  } else {
    if (referralCode) referralCode.textContent = "-";
    if (referralLink) referralLink.value = "";
    if (referralCount) referralCount.textContent = "0";
    if (referralList) referralList.textContent = "Silakan login.";
  }
});
