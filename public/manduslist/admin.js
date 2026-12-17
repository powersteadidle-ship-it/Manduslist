// ============================================================
// ADMIN CONSOLE
//
// SECURITY NOTE (read this): since the list has no user accounts,
// this password check happens entirely in the browser, not on a
// server. That's fine for keeping casual/family use tidy, but it
// is NOT strong security — anyone who really wanted to could view
// this file's source and find the password, and Firestore's rules
// treat every visitor (regular or admin) the same, since there's
// no real login to tell them apart. Good enough to stop honest
// people from fiddling with the lock; not meant to stop a
// determined snoop. Don't reuse a password you care about.
// ============================================================

import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, doc, setDoc, collection, getDocs, deleteDoc, writeBatch, query, where, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// 👇 CHANGE THIS before you deploy.
const ADMIN_PASSWORD = "changeme123;

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
signInAnonymously(auth).catch(console.error);

const loginCard = document.getElementById("login-card");
const controlsCard = document.getElementById("controls-card");
const passwordInput = document.getElementById("password-input");
const passwordError = document.getElementById("password-error");
const loginBtn = document.getElementById("login-btn");
const lockSwitch = document.getElementById("lock-switch");
const clearCheckedBtn = document.getElementById("clear-checked-admin-btn");
const clearAllBtn = document.getElementById("clear-all-admin-btn");
const scheduleInput = document.getElementById("schedule-input");
const setScheduleBtn = document.getElementById("set-schedule-btn");
const scheduleActive = document.getElementById("schedule-active");
const scheduleActiveText = document.getElementById("schedule-active-text");
const cancelScheduleBtn = document.getElementById("cancel-schedule-btn");

const BRUSSELS_TZ = "Europe/Brussels";

// Interprets a "YYYY-MM-DDTHH:mm" string as Europe/Brussels wall-clock
// time (regardless of the device's own timezone) and returns the
// matching UTC epoch ms. Handles CET/CEST automatically.
function brusselsLocalToUtcMs(dateTimeLocalStr) {
  const naiveUtc = new Date(dateTimeLocalStr + ":00Z");
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: BRUSSELS_TZ, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
  const parts = fmt.formatToParts(naiveUtc).reduce((acc, p) => (acc[p.type] = p.value, acc), {});
  const asIfUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const offsetMs = asIfUtc - naiveUtc.getTime();
  return naiveUtc.getTime() - offsetMs;
}

function formatBrusselsTime(ms) {
  return new Intl.DateTimeFormat("nl-BE", {
    timeZone: BRUSSELS_TZ, day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit"
  }).format(new Date(ms)) + " (BE tijd)";
}

async function syncLockSwitch() {
  const statusSnap = await getDocs(query(collection(db, "meta")));
  const statusDoc = statusSnap.docs.find(d => d.id === "status");
  lockSwitch.checked = !!(statusDoc && statusDoc.data().locked);
}

function showControls() {
  loginCard.style.display = "none";
  controlsCard.style.display = "block";
  syncLockSwitch();
}

async function tryLogin() {
  if (passwordInput.value === ADMIN_PASSWORD) {
    sessionStorage.setItem("isAdmin", "1");
    showControls();
  } else {
    passwordError.classList.add("show");
  }
}

loginBtn.addEventListener("click", tryLogin);
passwordInput.addEventListener("keydown", (e) => { if (e.key === "Enter") tryLogin(); });

if (sessionStorage.getItem("isAdmin") === "1") {
  showControls();
}

lockSwitch.addEventListener("change", async () => {
  await setDoc(doc(db, "meta", "status"), {
    locked: lockSwitch.checked
  }, { merge: true });
});

clearCheckedBtn.addEventListener("click", async () => {
  const snap = await getDocs(query(collection(db, "items"), where("checked", "==", true)));
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach(d => batch.delete(d.ref));
  await batch.commit();
});

clearAllBtn.addEventListener("click", async () => {
  if (!confirm("Clear the ENTIRE list? This can't be undone.")) return;
  const snap = await getDocs(collection(db, "items"));
  const batch = writeBatch(db);
  snap.docs.forEach(d => batch.delete(d.ref));
  await batch.commit();
});

setScheduleBtn.addEventListener("click", async () => {
  if (!scheduleInput.value) return;
  const scheduledLockAt = brusselsLocalToUtcMs(scheduleInput.value);
  if (scheduledLockAt <= Date.now()) {
    alert("Pick a time in the future.");
    return;
  }
  await setDoc(doc(db, "meta", "status"), { scheduledLockAt }, { merge: true });
  scheduleInput.value = "";
});

cancelScheduleBtn.addEventListener("click", async () => {
  await setDoc(doc(db, "meta", "status"), { scheduledLockAt: null }, { merge: true });
});

onSnapshot(doc(db, "meta", "status"), (snap) => {
  const data = snap.exists() ? snap.data() : {};
  if (data.scheduledLockAt) {
    scheduleActive.classList.add("show");
    scheduleActiveText.textContent = `Locking at ${formatBrusselsTime(data.scheduledLockAt)}`;
  } else {
    scheduleActive.classList.remove("show");
  }
});
