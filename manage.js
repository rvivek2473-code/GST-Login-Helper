// manage.js — GST Login Helper v5
import { decryptJson, encryptJson, fingerprint, validatePassword } from "./crypto.js";
import { getLocal, setLocal, getSession, setSession, getAttempts, setAttempts, clearAttempts } from "./storage.js";

const $ = id => document.getElementById(id);

const el = {
  syncBadge:             $("syncBadge"),
  unlockSection:         $("unlockSection"),
  contentSection:        $("contentSection"),
  managePassword:        $("managePassword"),
  manageUnlockBtn:       $("manageUnlockBtn"),
  manageUnlockMsg:       $("manageUnlockMsg"),
  profilesBody:          $("profilesBody"),
  profileCount:          $("profileCount"),
  profileSearch:         $("profileSearch"),
  currentPassword:       $("currentPassword"),
  newMasterPassword:     $("newMasterPassword"),
  confirmMasterPassword: $("confirmMasterPassword"),
  savePasswordBtn:       $("savePasswordBtn"),
  passwordMsg:           $("passwordMsg"),
};

const LOCKOUT_KEY = "manageLockoutAttempts";
let masterPassword = "";
let records        = [];

init();

async function init() {
  const { initialized, lastSyncAt } = await getLocal(["initialized", "lastSyncAt"]);
  if (!initialized) {
    el.syncBadge.textContent = "Not initialized";
    el.unlockSection.classList.remove("hidden");
    el.manageUnlockMsg.textContent = "Open the popup first to complete setup.";
    el.manageUnlockBtn.disabled = true;
    return;
  }

  updateSyncBadge(lastSyncAt);

  // Master password is always required — check session first
  const session = await getSession(["unlocked", "currentMasterPassword"]);
  if (session.unlocked && session.currentMasterPassword) {
    masterPassword = session.currentMasterPassword;
    await decryptAndLoad();
    return;
  }

  // Show unlock form — check lockout state first
  el.unlockSection.classList.remove("hidden");
  await checkAndShowLockout();
  el.manageUnlockBtn.onclick = handleUnlock;
  el.managePassword.addEventListener("keydown", e => { if (e.key === "Enter") el.manageUnlockBtn.click(); });
}

// ── Brute-force lockout helpers ───────────────────────────────────────────────
function lockoutThreshold(count) {
  if (count >= 11) return 15 * 60 * 1000;
  if (count >= 8)  return  5 * 60 * 1000;
  if (count >= 5)  return  1 * 60 * 1000;
  return 0;
}

async function checkAndShowLockout() {
  const data = await getAttempts(LOCKOUT_KEY);
  if (data.lockedUntil > Date.now()) {
    const remaining = data.lockedUntil - Date.now();
    el.manageUnlockBtn.disabled = true;
    el.managePassword.disabled  = true;
    startLockoutCountdown(remaining);
    return true;
  }
  return false;
}

function startLockoutCountdown(remainingMs) {
  const update = () => {
    const ms = Math.max(0, remainingMs);
    const m  = Math.floor(ms / 60000);
    const s  = Math.floor((ms % 60000) / 1000);
    el.manageUnlockMsg.textContent = `Too many attempts. Try again in ${m}:${s.toString().padStart(2, "0")}`;
    el.manageUnlockMsg.className = "note err";
    if (ms <= 0) {
      el.manageUnlockBtn.disabled = false;
      el.managePassword.disabled  = false;
      el.manageUnlockMsg.textContent = "";
      el.manageUnlockMsg.className = "note";
    }
  };
  update();
  const interval = setInterval(() => {
    remainingMs -= 1000;
    update();
    if (remainingMs <= 0) clearInterval(interval);
  }, 1000);
}

async function handleUnlock() {
  const pw = el.managePassword.value.trim();
  if (!pw) { el.manageUnlockMsg.textContent = "Enter your master password."; return; }

  // Check lockout
  const lockData = await getAttempts(LOCKOUT_KEY);
  if (lockData.lockedUntil > Date.now()) {
    await checkAndShowLockout();
    return;
  }

  const { masterHash, encryptedVault } = await getLocal(["masterHash", "encryptedVault"]);
  const hash = await fingerprint(pw);
  if (hash !== masterHash) {
    // Record failed attempt
    const count = lockData.count + 1;
    const threshold = lockoutThreshold(count);
    const lockedUntil = threshold > 0 ? Date.now() + threshold : 0;
    await setAttempts(LOCKOUT_KEY, { count, lockedUntil });
    if (lockedUntil > Date.now()) {
      el.manageUnlockBtn.disabled = true;
      el.managePassword.disabled  = true;
      startLockoutCountdown(lockedUntil - Date.now());
    } else {
      const remaining = 5 - count;
      el.manageUnlockMsg.textContent = remaining > 0
        ? `Incorrect password. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
        : "Incorrect password.";
      el.manageUnlockMsg.className = "note err";
    }
    return;
  }

  // Success — clear lockout, decrypt, load
  await clearAttempts(LOCKOUT_KEY);
  try {
    records = await decryptJson(pw, encryptedVault);
    masterPassword = pw;
    await setSession({ unlocked: true, currentMasterPassword: pw });
    el.unlockSection.classList.add("hidden");
    loadContent();
  } catch {
    el.manageUnlockMsg.textContent = "Unable to unlock vault.";
    el.manageUnlockMsg.className = "note err";
  }
}

async function decryptAndLoad() {
  const { encryptedVault } = await getLocal(["encryptedVault"]);
  records = await decryptJson(masterPassword, encryptedVault);
  el.unlockSection.classList.add("hidden");
  loadContent();
}

function loadContent() {
  el.contentSection.classList.remove("hidden");
  renderTable(records);
  el.savePasswordBtn.onclick = changePassword;
  el.profileSearch.oninput = () => {
    const q = el.profileSearch.value.toLowerCase();
    renderTable(q ? records.filter(r =>
      (r.entityName || "").toLowerCase().includes(q) ||
      (r.groupName  || "").toLowerCase().includes(q) ||
      (r.gstin      || "").toLowerCase().includes(q)
    ) : records);
  };
}

function renderTable(list) {
  el.profilesBody.innerHTML = "";
  el.profileCount.textContent = list.length ? `(${list.length})` : "";
  list.forEach((item, i) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${i + 1}</td>
      <td>${esc(item.groupName || "")}</td>
      <td>${esc(item.entityName || "")}</td>
      <td class="mono">${esc(item.gstin || "")}</td>
      <td>${esc(item.username || "")}</td>`;
    el.profilesBody.appendChild(tr);
  });
}

async function changePassword() {
  const curPw  = el.currentPassword.value.trim();
  const newPw  = el.newMasterPassword.value.trim();
  const newPw2 = el.confirmMasterPassword.value.trim();

  if (!curPw) return msg("Enter your current password first.", "err");

  const { masterHash } = await getLocal(["masterHash"]);
  const h = await fingerprint(curPw);
  if (h !== masterHash) return msg("Current password is incorrect.", "err");

  // Use same strong validation as popup
  const errors = validatePassword(newPw);
  if (errors.length) return msg(errors[0], "err");
  if (newPw !== newPw2) return msg("New passwords don't match.", "err");

  try {
    const newHash  = await fingerprint(newPw);
    const newVault = await encryptJson(newPw, records);
    await setLocal({ masterHash: newHash, encryptedVault: newVault, protectionEnabled: true });
    await setSession({ currentMasterPassword: newPw });
    masterPassword = newPw;
    el.currentPassword.value = "";
    el.newMasterPassword.value = "";
    el.confirmMasterPassword.value = "";
    msg("Password updated successfully.", "ok");
  } catch (err) {
    msg(err.message, "err");
  }
}

function updateSyncBadge(ts) {
  el.syncBadge.textContent = ts ? `Last sync: ${new Date(ts).toLocaleString()}` : "Ready";
}

function msg(text, type = "") {
  el.passwordMsg.textContent = text;
  el.passwordMsg.className   = "note" + (type === "err" ? " err" : type === "ok" ? " ok" : "");
}

function esc(str) {
  return String(str).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}
