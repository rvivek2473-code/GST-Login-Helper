// popup.js — GST Login Helper v5
import { fingerprint, encryptJson, decryptJson, encryptBackup, decryptBackup, hashPin, validatePassword, passwordStrength, clearCachedKey } from "./crypto.js";
import { getLocal, setLocal, getSession, setSession, clearSession, clearAllSession, saveSettings, getState, getAttempts, setAttempts, clearAttempts } from "./storage.js";
import { importFromFile, linkFile, getLinkedFileName, refreshFromLinked, syncToLinked, unlinkFile } from "./excel.js";
import { idbGet } from "./db.js";

const $ = id => document.getElementById(id);

const ICON = {
  eye:    `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>`,
  eyeOff: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`,
  edit:   `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash:  `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
};

const el = {
  setupView:$("setupView"),unlockView:$("unlockView"),mainView:$("mainView"),
  setupPasswordStep:$("setupPasswordStep"),
  setupPassword:$("setupPassword"),setupPasswordConfirm:$("setupPasswordConfirm"),
  setupPasswordStrength:$("setupPasswordStrength"),setupPasswordStrengthFill:$("setupPasswordStrengthFill"),
  setupPasswordStrengthLabel:$("setupPasswordStrengthLabel"),
  setupMsg:$("setupMsg"),setupBackBtn:$("setupBackBtn"),setupBtn:$("setupBtn"),
  unlockPassword:$("unlockPassword"),unlockMsg:$("unlockMsg"),unlockBtn:$("unlockBtn"),
  unlockLockoutBar:$("unlockLockoutBar"),unlockCountdown:$("unlockCountdown"),
  lockBtn:$("lockBtn"),
  tabBtns:document.querySelectorAll(".tab-btn"),tabEntities:$("tab-entities"),tabSettings:$("tab-settings"),
  searchInput:$("searchInput"),addEntityBtn:$("addEntityBtn"),entityList:$("entityList"),
  statsEntities:$("statsEntities"),statsGroups:$("statsGroups"),
  statusDot:$("statusDot"),statusDot2:$("statusDot2"),statusText:$("statusText"),
  protectionSubtext:$("protectionSubtext"),toggleProtectionBtn:$("toggleProtectionBtn"),
  autoLockSelect:$("autoLockSelect"),
  changePasswordToggleRow:$("changePasswordToggleRow"),changePasswordArrow:$("changePasswordArrow"),
  changePasswordSection:$("changePasswordSection"),oldMasterPassword:$("oldMasterPassword"),
  newMasterPassword:$("newMasterPassword"),confirmMasterPassword:$("confirmMasterPassword"),
  passwordMsg:$("passwordMsg"),savePasswordBtn:$("savePasswordBtn"),
  pinSubtext:$("pinSubtext"),togglePinBtn:$("togglePinBtn"),pinSetupFields:$("pinSetupFields"),
  pinVerifyFields:$("pinVerifyFields"),managePinInput:$("managePinInput"),managePinMsg:$("managePinMsg"),
  managePinLockout:$("managePinLockout"),managePinCountdown:$("managePinCountdown"),
  cancelManagePinBtn:$("cancelManagePinBtn"),verifyManagePinBtn:$("verifyManagePinBtn"),
  newPinInput:$("newPinInput"),confirmPinInput:$("confirmPinInput"),pinSetupMsg:$("pinSetupMsg"),savePinBtn:$("savePinBtn"),
  pinLocksPanel:$("pinLocksPanel"),pinLockEye:$("pinLockEye"),pinLockEdit:$("pinLockEdit"),
  pinLockDelete:$("pinLockDelete"),pinLockChangeExpired:$("pinLockChangeExpired"),
  changePinToggleRow:$("changePinToggleRow"),changePinArrow:$("changePinArrow"),changePinSection:$("changePinSection"),
  changePinNewInput:$("changePinNewInput"),changePinConfirmInput:$("changePinConfirmInput"),
  changePinMsg:$("changePinMsg"),savePinChangeBtn:$("savePinChangeBtn"),disablePinBtn:$("disablePinBtn"),
  excelSyncBadge:$("excelSyncBadge"),
  linkedFileInfo:$("linkedFileInfo"),linkedFileName:$("linkedFileName"),unlinkFileBtn:$("unlinkFileBtn"),
  linkExcelBtn:$("linkExcelBtn"),refreshFromExcelBtn:$("refreshFromExcelBtn"),syncToExcelBtn:$("syncToExcelBtn"),
  excelMsg:$("excelMsg"),
  exportBackupBtn:$("exportBackupBtn"),backupImportInput:$("backupImportInput"),backupMsg:$("backupMsg"),
  clearVaultBtn:$("clearVaultBtn"),
  clearVaultModal:$("clearVaultModal"),clearVaultBackdrop:$("clearVaultBackdrop"),
  cancelClearVaultBtn:$("cancelClearVaultBtn"),confirmClearVaultBtn:$("confirmClearVaultBtn"),
  quickBackupBeforeClearBtn:$("quickBackupBeforeClearBtn"),
  clearVaultPasswordModal:$("clearVaultPasswordModal"),clearVaultPasswordBackdrop:$("clearVaultPasswordBackdrop"),
  clearVaultPassword:$("clearVaultPassword"),clearVaultPasswordMsg:$("clearVaultPasswordMsg"),
  cancelClearVaultPasswordBtn:$("cancelClearVaultPasswordBtn"),confirmClearVaultPasswordBtn:$("confirmClearVaultPasswordBtn"),
  entityModal:$("entityModal"),entityModalBackdrop:$("entityModalBackdrop"),entityModalTitle:$("entityModalTitle"),
  closeEntityModal:$("closeEntityModal"),editGroupName:$("editGroupName"),editEntityName:$("editEntityName"),
  editGstin:$("editGstin"),editUsername:$("editUsername"),editPassword:$("editPassword"),
  gstinHint:$("gstinHint"),editMsg:$("editMsg"),cancelEntityBtn:$("cancelEntityBtn"),saveEntityBtn:$("saveEntityBtn"),
  deleteModal:$("deleteModal"),deleteModalBackdrop:$("deleteModalBackdrop"),deleteEntityName:$("deleteEntityName"),
  cancelDeleteBtn:$("cancelDeleteBtn"),confirmDeleteBtn:$("confirmDeleteBtn"),
  importConfirmModal:$("importConfirmModal"),importConfirmBackdrop:$("importConfirmBackdrop"),
  importRecordCount:$("importRecordCount"),cancelImportBtn:$("cancelImportBtn"),confirmImportBtn:$("confirmImportBtn"),
  backupExportModal:$("backupExportModal"),backupExportBackdrop:$("backupExportBackdrop"),
  backupExportPassword:$("backupExportPassword"),backupExportPasswordConfirm:$("backupExportPasswordConfirm"),
  backupExportMsg:$("backupExportMsg"),cancelBackupExportBtn:$("cancelBackupExportBtn"),
  confirmBackupExportBtn:$("confirmBackupExportBtn"),
  backupPwStrength:$("backupPwStrength"),backupPwStrengthFill:$("backupPwStrengthFill"),backupPwStrengthLabel:$("backupPwStrengthLabel"),
  backupImportPasswordModal:$("backupImportPasswordModal"),backupImportPasswordBackdrop:$("backupImportPasswordBackdrop"),
  backupImportPassword:$("backupImportPassword"),backupImportPasswordMsg:$("backupImportPasswordMsg"),
  cancelBackupImportPasswordBtn:$("cancelBackupImportPasswordBtn"),confirmBackupImportPasswordBtn:$("confirmBackupImportPasswordBtn"),
  pinModal:$("pinModal"),pinModalBackdrop:$("pinModalBackdrop"),pinModalTitle:$("pinModalTitle"),
  pinModalDesc:$("pinModalDesc"),pinLockoutBar:$("pinLockoutBar"),pinCountdown:$("pinCountdown"),
  pinInput:$("pinInput"),pinMsg:$("pinMsg"),cancelPinBtn:$("cancelPinBtn"),confirmPinBtn:$("confirmPinBtn"),
  changeExpiredModal:$("changeExpiredModal"),changeExpiredBackdrop:$("changeExpiredBackdrop"),
  changeExpiredEntityName:$("changeExpiredEntityName"),closeChangeExpiredModal:$("closeChangeExpiredModal"),
  changeExpiredOldPass:$("changeExpiredOldPass"),changeExpiredNewPass:$("changeExpiredNewPass"),
  changeExpiredConfirmPass:$("changeExpiredConfirmPass"),changeExpiredWrongPage:$("changeExpiredWrongPage"),
  changeExpiredMsg:$("changeExpiredMsg"),cancelChangeExpiredBtn:$("cancelChangeExpiredBtn"),
  confirmChangeExpiredBtn:$("confirmChangeExpiredBtn"),
};

const state = {
  initialized:false, protectionEnabled:false,
  records:[], settings:{}, editingId:null, deletingId:null,
  visibleCredIds:new Set(),
  pendingImportRecords:null, pendingImportEncrypted:null,
  changeExpiredEntityId:null, pinCallback:null,
  lockoutTimers:[], _managePinVerified:null,
};

// ── Boot ──────────────────────────────────────────────────────────────────────
// Open port so background can detect popup close (reliable auto-lock)
try { chrome.runtime.connect({ name: "popup" }); } catch {}

// Run DOM bindings immediately — synchronous, no storage needed
bindPasswordEyes();
bindStrengthIndicators();
document.addEventListener("click", onGlobalClick, true);

// Boot async — storage reads happen after UI is visible
(async () => { try { await boot(); } catch(e) { showStatus("Extension error: "+e.message,"error"); } })();

async function boot() {
  // Step 1: Read minimal flags only (fast — 2 keys)
  const [localData, sessionData] = await Promise.all([
    getLocal(["initialized","settings"]),
    getSession(["unlocked","currentMasterPassword"])
  ]);

  state.settings    = {...(localData.settings||{})};
  state.initialized = !!localData.initialized;
  state.protectionEnabled = true; // always true — master password is mandatory

  if (!state.initialized) { showView("setup"); return; }

  // Check lockout before showing unlock screen
  await checkMasterLockout();

  if (sessionData.unlocked && sessionData.currentMasterPassword) {
    // Session valid — show main immediately, decrypt vault after
    showView("main");
    await loadVaultWith(sessionData.currentMasterPassword);
    await postUnlock();
    return;
  }

  showView("unlock");
}

async function postUnlock() {
  // Persist session (non-blocking)
  if (state.settings.autoLockMinutes !== -2 && state.protectionEnabled) {
    const pw = await getMasterPw();
    if (pw) setSession({ unlocked:true, currentMasterPassword:pw }).catch(()=>{});
  }
  // Render immediately — synchronous
  renderSettings();
  renderEntityList();
  bindBackgroundMessages();
  // Defer non-critical ops — don't block entity list display
  setTimeout(async () => {
    await updateLinkedFileUI();
    await checkExcelSyncIndicator();
  }, 100);
}

function showView(v) {
  [el.setupView,el.unlockView,el.mainView].forEach(x=>x.classList.add("hidden"));
  closeAllDropdowns();
  hideAllCredentials();
  ({setup:el.setupView,unlock:el.unlockView,main:el.mainView})[v].classList.remove("hidden");
}

// ── Update 8: Master password never in state ──────────────────────────────────
async function getMasterPw() {
  try {
    const s = await getSession(["currentMasterPassword"]);
    return s.currentMasterPassword || null;
  } catch { return null; }
}
async function storeMasterPw(pw) {
  await setSession({ unlocked:true, currentMasterPassword:pw });
}

// ── Update 1: Global auto-close / auto-hide system ────────────────────────────
// All openable panels registered here
const DROPDOWN_IDS = [
  "changePasswordSection",
  "pinSetupFields","pinVerifyFields","pinLocksPanel",
];

function closeAllDropdowns() {
  DROPDOWN_IDS.forEach(id => {
    const el2 = document.getElementById(id);
    if (el2) el2.classList.add("hidden");
  });
  // Reset arrows
  if (el.changePasswordArrow) el.changePasswordArrow.classList.remove("open");
  if (el.changePinArrow)       el.changePinArrow.classList.remove("open");
  // Close change pin section too
  const cps = document.getElementById("changePinSection");
  if (cps) cps.classList.add("hidden");
}

function hideAllCredentials() {
  if (state.visibleCredIds.size > 0) {
    state.visibleCredIds.clear();
    if (document.getElementById("entityList")) renderEntityList();
  }
}

function onGlobalClick(e) {
  // If click is outside settings section — close dropdowns
  const inSettings = e.target.closest(".settings-section");
  if (!inSettings && el.mainView && !el.mainView.classList.contains("hidden")) {
    // Only close if a panel is actually open
    const anyOpen = DROPDOWN_IDS.some(id => {
      const el2 = document.getElementById(id);
      return el2 && !el2.classList.contains("hidden");
    });
    if (anyOpen) closeAllDropdowns();
  }
  // If click is outside entity cards — hide credentials
  const inCard = e.target.closest(".entity-card");
  if (!inCard && state.visibleCredIds.size > 0) {
    hideAllCredentials();
  }
}

// ── Password eyes ─────────────────────────────────────────────────────────────
function bindPasswordEyes() {
  document.querySelectorAll(".input-eye").forEach(btn => {
    btn.addEventListener("click", () => {
      const t = document.getElementById(btn.dataset.target);
      if (!t) return;
      const show = t.type === "password";
      t.type = show ? "text" : "password";
      btn.textContent = show ? "🙈" : "👁";
    });
  });
}

// ── Update 5: Live password strength indicators ───────────────────────────────
function bindStrengthIndicators() {
  const pairs = [
    ["setupPassword",        "setupPasswordStrength",   "setupPasswordStrengthFill",   "setupPasswordStrengthLabel"],
    ["backupExportPassword", "backupPwStrength",         "backupPwStrengthFill",         "backupPwStrengthLabel"],
  ];
  pairs.forEach(([inputId, barId, fillId, labelId]) => {
    const input = $(inputId), bar = $(barId), fill = $(fillId), label = $(labelId);
    if (!input || !bar || !fill || !label) return;
    input.addEventListener("input", () => {
      const v = input.value;
      if (!v) { bar.classList.add("hidden"); label.textContent=""; return; }
      bar.classList.remove("hidden");
      const s = passwordStrength(v);
      const pct = [0,25,50,75,100][s.level];
      fill.style.width = pct + "%";
      fill.style.background = s.color;
      label.textContent = s.label;
      label.style.color = s.color;
    });
  });
}

// ── Brute-force helpers ───────────────────────────────────────────────────────
function lockoutThreshold(count) {
  if (count >= 11) return 15*60*1000;
  if (count >= 8)  return 5*60*1000;
  if (count >= 5)  return 1*60*1000;
  return 0;
}
async function recordFailedAttempt(key) {
  const data = await getAttempts(key);
  if (data.lockedUntil > Date.now()) return data;
  const count = data.count + 1;
  const threshold = lockoutThreshold(count);
  const lockedUntil = threshold > 0 ? Date.now() + threshold : 0;
  const updated = { count, lockedUntil };
  await setAttempts(key, updated);
  return updated;
}
async function checkLockout(key) {
  const data = await getAttempts(key);
  if (data.lockedUntil > Date.now()) return { locked:true, remainingMs:data.lockedUntil-Date.now() };
  return { locked:false };
}
function startCountdown(remainingMs, countdownEl, lockoutBarEl, onUnlock) {
  lockoutBarEl.classList.remove("hidden");
  state.lockoutTimers.forEach(clearInterval);
  state.lockoutTimers = [];
  const update = () => {
    const ms = Math.max(0, remainingMs);
    const m  = Math.floor(ms/60000), s = Math.floor((ms%60000)/1000);
    countdownEl.textContent = `${m}:${s.toString().padStart(2,"0")}`;
    if (ms <= 0) { lockoutBarEl.classList.add("hidden"); if(onUnlock) onUnlock(); }
  };
  update();
  const iv = setInterval(() => { remainingMs -= 1000; update(); if(remainingMs <= 0) clearInterval(iv); }, 1000);
  state.lockoutTimers.push(iv);
}
async function checkMasterLockout() {
  const { locked, remainingMs } = await checkLockout("masterAttempts");
  if (locked) { el.unlockBtn.disabled=true; startCountdown(remainingMs,el.unlockCountdown,el.unlockLockoutBar,()=>el.unlockBtn.disabled=false); }
}

// ── Setup ─────────────────────────────────────────────────────────────────────
el.setupBackBtn.onclick = () => { setMsg(el.setupMsg,""); el.setupPassword.value=""; el.setupPasswordConfirm.value=""; };
el.setupBtn.onclick = async () => {
  const pw=el.setupPassword.value.trim(), pw2=el.setupPasswordConfirm.value.trim();
  const errors = validatePassword(pw);
  if (errors.length) return setMsg(el.setupMsg, errors[0], "err");
  if (pw!==pw2) return setMsg(el.setupMsg,"Passwords do not match.","err");
  setMsg(el.setupMsg,"Setting up…");
  try {
    const masterHash=await fingerprint(pw), encryptedVault=await encryptJson(pw,[]);
    await setLocal({initialized:true,protectionEnabled:true,masterHash,encryptedVault});
    await storeMasterPw(pw);
    Object.assign(state,{initialized:true,protectionEnabled:true,records:[]});
    showView("main"); await postUnlock();
  } catch(e) { setMsg(el.setupMsg,"Setup failed: "+e.message,"err"); }
};

// ── Unlock ────────────────────────────────────────────────────────────────────
el.unlockBtn.onclick = async () => {
  const { locked, remainingMs } = await checkLockout("masterAttempts");
  if (locked) { el.unlockBtn.disabled=true; startCountdown(remainingMs,el.unlockCountdown,el.unlockLockoutBar,()=>el.unlockBtn.disabled=false); return; }
  const pw = el.unlockPassword.value;
  if (!pw) return setMsg(el.unlockMsg,"Enter your password.","err");
  setMsg(el.unlockMsg,"Verifying…");
  try {
    const {masterHash} = await getLocal(["masterHash"]);
    if (await fingerprint(pw) !== masterHash) {
      const data = await recordFailedAttempt("masterAttempts");
      if (data.lockedUntil > Date.now()) { el.unlockBtn.disabled=true; startCountdown(data.lockedUntil-Date.now(),el.unlockCountdown,el.unlockLockoutBar,()=>el.unlockBtn.disabled=false); return setMsg(el.unlockMsg,"Too many attempts. Temporarily locked.","err"); }
      return setMsg(el.unlockMsg,`Incorrect password.${5-data.count>0?" "+( 5-data.count)+" attempts remaining.":""}` ,"err");
    }
    await clearAttempts("masterAttempts");
    await loadVaultWith(pw);
    await storeMasterPw(pw);
    showView("main"); await postUnlock();
  } catch { setMsg(el.unlockMsg,"Unlock failed. Try again.","err"); }
};
el.unlockPassword.onkeydown = e => { if(e.key==="Enter") el.unlockBtn.click(); };

// ── Vault ─────────────────────────────────────────────────────────────────────
async function loadVaultWith(pw) {
  const {encryptedVault} = await getLocal(["encryptedVault"]);
  // decryptJson caches the CryptoKey internally — all subsequent encryptJson calls reuse it
  state.records = encryptedVault ? await decryptJson(pw, encryptedVault) : [];
  // pw goes out of scope — not stored in state
}
async function persistVault() {
  const pw = await getMasterPw();
  if (!pw) throw new Error("Session expired. Please lock and unlock again.");
  await setLocal({encryptedVault: await encryptJson(pw, state.records), lastSyncAt: new Date().toISOString()});
}

// ── Lock ──────────────────────────────────────────────────────────────────────
el.lockBtn.onclick = async () => {
  clearCachedKey();          // clear cached CryptoKey on manual lock
  await clearAllSession();
  try { await chrome.alarms.clear("autoLock"); } catch {}
  window.close();
};

// ── Tabs — Update 1: close dropdowns + hide creds on switch ──────────────────
el.tabBtns.forEach(btn => {
  btn.onclick = () => {
    el.tabBtns.forEach(b=>b.classList.toggle("active",b===btn));
    el.tabEntities.classList.toggle("hidden",btn.dataset.tab!=="entities");
    el.tabSettings.classList.toggle("hidden",btn.dataset.tab!=="settings");
    closeAllDropdowns();
    hideAllCredentials();
  };
});

// ── Update 2: Entity list with batched rendering ──────────────────────────────
let _renderBatchTimer = null;

function renderEntityList() {
  const q = el.searchInput.value.trim().toLowerCase();
  const list = q ? state.records.filter(r=>
    (r.entityName||"").toLowerCase().includes(q)||(r.groupName||"").toLowerCase().includes(q)||(r.gstin||"").toLowerCase().includes(q)
  ) : [...state.records];

  const total  = state.records.length;
  const groups = new Set(state.records.map(r=>r.groupName).filter(Boolean)).size;
  if(el.statsEntities) el.statsEntities.textContent=`${total} ${total===1?"Entity":"Entities"}`;
  if(el.statsGroups)   el.statsGroups.textContent=`${groups} ${groups===1?"Group":"Groups"}`;

  el.entityList.innerHTML="";
  if (!list.length) {
    el.entityList.innerHTML=`<div class="empty-state"><div class="empty-icon">${q?"🔍":"📂"}</div><div class="empty-text">${q?"No matches found.":"No entities yet.<br>Click <strong>+ Add</strong> to get started."}</div></div>`;
    return;
  }

  const BATCH = 8;
  // Render first batch immediately — no freeze
  const firstBatch = list.slice(0, BATCH);
  firstBatch.forEach(rec => el.entityList.appendChild(buildCard(rec)));

  // Render rest in background using requestAnimationFrame
  if (_renderBatchTimer) clearTimeout(_renderBatchTimer);
  if (list.length > BATCH) {
    let idx = BATCH;
    const renderNext = () => {
      if (idx >= list.length) return;
      const batch = list.slice(idx, idx + BATCH);
      batch.forEach(rec => el.entityList.appendChild(buildCard(rec)));
      idx += BATCH;
      if (idx < list.length) requestAnimationFrame(renderNext);
    };
    requestAnimationFrame(renderNext);
  }
}

function buildCard(rec) {
  const show = state.visibleCredIds.has(rec.id);
  const s = state.settings;
  const pinEnabled = s.actionPinEnabled;
  const locks = s.actionPinLocks || {};
  const MASK = "••••••••";
  const card = document.createElement("div");
  card.className="entity-card"; card.dataset.id=rec.id;
  card.innerHTML=`
    <div class="card-top-row">
      <span class="card-entity-name">${esc(rec.entityName||"Unnamed")}</span>
      <button class="card-chg-btn card-chg-btn-sm" title="Change expired GST portal password">Change Expired Password</button>
    </div>
    <div class="card-bottom-row">
      <div class="card-meta">
        <span class="card-gstin">${esc(rec.gstin||"—")}</span>
        ${rec.groupName?`<span style="width:3px;height:3px;border-radius:50%;background:#8aa0b8;flex-shrink:0"></span><span class="card-group-tag">${esc(rec.groupName)}</span>`:""}
      </div>
      <div class="card-btns">
        <button class="cbtn cbtn-eye${show?" active":""}" title="${show?"Hide":"Show"} credentials">${show?ICON.eyeOff:ICON.eye}</button>
        <button class="cbtn cbtn-edit" title="Edit">${ICON.edit}</button>
        <button class="cbtn cbtn-del"  title="Delete">${ICON.trash}</button>
      </div>
    </div>
    <div class="card-creds-row${show?"":" hidden"}">
      <div class="cred-cell"><div class="cred-lbl">User ID</div><div class="cred-val">${esc(show?(rec.username||"—"):MASK)}</div></div>
      <div class="cred-cell"><div class="cred-lbl">Password</div><div class="cred-val">${esc(show?(rec.password||"—"):MASK)}</div></div>
    </div>`;

  card.querySelector(".card-top-row").onclick = e => { if(e.target.closest(".card-chg-btn")) return; triggerFill(rec); };
  card.querySelector(".card-bottom-row").onclick = e => { if(e.target.closest(".card-btns")) return; triggerFill(rec); };
  card.querySelector(".card-chg-btn").onclick = e => {
    e.stopPropagation();
    if(pinEnabled && locks.changeExpired) requirePin(()=>openChangeExpiredModal(rec)); else openChangeExpiredModal(rec);
  };
  // Update 1: Eye — PIN only to SHOW, not hide. Showing hides all other cards first.
  card.querySelector(".cbtn-eye").onclick = e => {
    e.stopPropagation();
    const isShowing = state.visibleCredIds.has(rec.id);
    if (isShowing) {
      state.visibleCredIds.delete(rec.id);
      renderEntityList();
    } else {
      const show = () => {
        state.visibleCredIds.clear(); // hide all others first
        state.visibleCredIds.add(rec.id);
        renderEntityList();
      };
      if(pinEnabled && locks.eye) requirePin(show); else show();
    }
  };
  card.querySelector(".cbtn-edit").onclick = e => { e.stopPropagation(); if(pinEnabled&&locks.edit) requirePin(()=>openEntityModal(rec.id)); else openEntityModal(rec.id); };
  card.querySelector(".cbtn-del").onclick  = e => { e.stopPropagation(); if(pinEnabled&&locks.delete) requirePin(()=>openDeleteModal(rec.id)); else openDeleteModal(rec.id); };
  return card;
}

let _searchDebounce = null;
el.searchInput.oninput = () => {
  clearTimeout(_searchDebounce);
  _searchDebounce = setTimeout(() => renderEntityList(), 150);
};
el.addEntityBtn.onclick = () => { closeAllDropdowns(); hideAllCredentials(); openEntityModal(null); };

// Auto-hide on blur
window.addEventListener("blur", hideAllCredentials);

// ── Autofill ──────────────────────────────────────────────────────────────────
async function triggerFill(rec) {
  showStatus("Opening GST login…","info");
  try {
    const resp = await chrome.runtime.sendMessage({type:"OPEN_AND_FILL",payload:rec});
    if(resp?.ok) showStatus("Credentials filled ✓","success");
    else showStatus(resp?.error||"Fill failed.","error");
  } catch(e) { showStatus("Error: "+(e.message||e),"error"); }
}

// ── GSTIN validation ──────────────────────────────────────────────────────────
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const VALID_STATE_CODES = new Set([
  "01","02","03","04","05","06","07","08","09","10",
  "11","12","13","14","15","16","17","18","19","20",
  "21","22","23","24","26","27","29","30","31","32",
  "33","34","35","36","37","38","97","99"
]);
const STATE_NAMES = {
  "01":"Jammu & Kashmir","02":"Himachal Pradesh","03":"Punjab","04":"Chandigarh",
  "05":"Uttarakhand","06":"Haryana","07":"Delhi","08":"Rajasthan","09":"Uttar Pradesh",
  "10":"Bihar","11":"Sikkim","12":"Arunachal Pradesh","13":"Nagaland","14":"Manipur",
  "15":"Mizoram","16":"Tripura","17":"Meghalaya","18":"Assam","19":"West Bengal",
  "20":"Jharkhand","21":"Odisha","22":"Chhattisgarh","23":"Madhya Pradesh","24":"Gujarat",
  "26":"Dadra & Nagar Haveli and Daman & Diu","27":"Maharashtra","29":"Karnataka",
  "30":"Goa","31":"Lakshadweep","32":"Kerala","33":"Tamil Nadu","34":"Puducherry",
  "35":"Andaman & Nicobar Islands","36":"Telangana","37":"Andhra Pradesh",
  "38":"Ladakh","97":"Other Territory","99":"Centre"
};

function validateGstin(raw) {
  const v = raw.trim().toUpperCase();
  if (!v) return { valid: false, hint: "", cls: "" };
  if (v.length < 15) return { valid: false, hint: `${v.length}/15 — ${15-v.length} more needed`, cls: "err" };
  if (v.length > 15) return { valid: false, hint: "GSTIN must be exactly 15 characters.", cls: "err" };
  const stateCode = v.substring(0, 2);
  if (!VALID_STATE_CODES.has(stateCode)) return { valid: false, hint: `✗ Invalid state code "${stateCode}"`, cls: "err" };
  if (!GSTIN_REGEX.test(v)) return { valid: false, hint: "✗ Invalid GSTIN format", cls: "err" };
  const stateName = STATE_NAMES[stateCode] || "";
  return { valid: true, hint: `✓ Valid GSTIN${stateName ? " · " + stateName : ""}`, cls: "ok" };
}

el.editGstin.addEventListener("input", () => {
  const v = el.editGstin.value.trim().toUpperCase();
  if (!v) {
    el.gstinHint.textContent=""; el.gstinHint.className="gstin-hint";
    el.editGstin.className="form-input mono-input"; return;
  }
  const result = validateGstin(v);
  el.gstinHint.textContent = result.hint;
  el.gstinHint.className = "gstin-hint" + (result.cls ? " " + result.cls : "");
  el.editGstin.className = "form-input mono-input" + (result.cls === "ok" ? " input-ok" : result.cls === "err" ? " input-err" : "");
});
el.changeExpiredNewPass.addEventListener("input",()=>{el.changeExpiredConfirmPass.value=el.changeExpiredNewPass.value;});

// ── Entity modal ──────────────────────────────────────────────────────────────
function openEntityModal(id) {
  closeAllDropdowns(); hideAllCredentials();
  state.editingId=id; el.entityModalTitle.textContent=id?"Edit Entity":"Add Entity";
  const rec=id?state.records.find(r=>r.id===id):null;
  el.editGroupName.value=rec?.groupName||""; el.editEntityName.value=rec?.entityName||"";
  el.editGstin.value=rec?.gstin||""; el.editUsername.value=rec?.username||""; el.editPassword.value=rec?.password||"";
  el.editPassword.type="password";
  const eye=el.editPassword.closest(".input-wrap")?.querySelector(".input-eye"); if(eye) eye.textContent="👁";
  el.gstinHint.textContent=""; el.gstinHint.className="gstin-hint"; el.editGstin.className="form-input mono-input";
  if(rec?.gstin) el.editGstin.dispatchEvent(new Event("input"));
  setMsg(el.editMsg,""); el.entityModal.classList.remove("hidden");
  setTimeout(()=>el.editEntityName.focus(),80);
}
function closeEntityModal(){el.entityModal.classList.add("hidden");state.editingId=null;}
el.closeEntityModal.onclick=closeEntityModal; el.cancelEntityBtn.onclick=closeEntityModal; el.entityModalBackdrop.onclick=closeEntityModal;

el.saveEntityBtn.onclick = async()=>{
  const name=el.editEntityName.value.trim(), gstin=el.editGstin.value.trim().toUpperCase();
  if(!name) return setMsg(el.editMsg,"Entity name is required.","err");
  if(!gstin) return setMsg(el.editMsg,"Please enter GSTIN to save entity.","err");
  const gstinResult = validateGstin(gstin);
  if(!gstinResult.valid) return setMsg(el.editMsg, gstinResult.hint || "Invalid GSTIN.", "err");
  const dup=state.records.some(r=>r.id!==state.editingId&&r.gstin&&r.gstin.toUpperCase()===gstin);
  if(dup) return setMsg(el.editMsg,"An entity with this GSTIN already exists.","err");
  const rec={id:state.editingId||genId(),groupName:el.editGroupName.value.trim(),entityName:name,gstin,username:el.editUsername.value.trim(),password:el.editPassword.value};
  if(state.editingId){const i=state.records.findIndex(r=>r.id===state.editingId);if(i>=0)state.records[i]=rec;}
  else state.records.push(rec);
  try{await persistVault();closeEntityModal();renderEntityList();showStatus(state.editingId?"Entity updated.":"Entity added.","success");}
  catch(e){setMsg(el.editMsg,"Save failed: "+e.message,"err");}
};

// ── Delete modal ──────────────────────────────────────────────────────────────
function openDeleteModal(id){state.deletingId=id;el.deleteEntityName.textContent=state.records.find(r=>r.id===id)?.entityName||"this entity";el.deleteModal.classList.remove("hidden");}
function closeDeleteModal(){el.deleteModal.classList.add("hidden");state.deletingId=null;}
el.cancelDeleteBtn.onclick=closeDeleteModal; el.deleteModalBackdrop.onclick=closeDeleteModal;
el.confirmDeleteBtn.onclick=async()=>{
  if(!state.deletingId) return;
  state.records=state.records.filter(r=>r.id!==state.deletingId); state.visibleCredIds.delete(state.deletingId);
  try{await persistVault();closeDeleteModal();renderEntityList();showStatus("Entity deleted.","success");}
  catch(e){showStatus("Delete failed: "+e.message,"error");closeDeleteModal();}
};

// ── Change Expired Password modal ─────────────────────────────────────────────
function openChangeExpiredModal(rec){
  state.changeExpiredEntityId=rec.id;
  el.changeExpiredEntityName.textContent=rec.entityName||"";
  el.changeExpiredOldPass.value=rec.password||"";
  el.changeExpiredNewPass.value=""; el.changeExpiredConfirmPass.value="";
  el.changeExpiredNewPass.type="password";
  const eye=el.changeExpiredNewPass.closest(".input-wrap")?.querySelector(".input-eye"); if(eye) eye.textContent="👁";
  el.changeExpiredWrongPage.classList.add("hidden"); setMsg(el.changeExpiredMsg,"");
  el.changeExpiredModal.classList.remove("hidden");
  setTimeout(()=>el.changeExpiredNewPass.focus(),100);
}
function closeChangeExpiredModal(){el.changeExpiredModal.classList.add("hidden");state.changeExpiredEntityId=null;}
el.closeChangeExpiredModal.onclick=closeChangeExpiredModal; el.cancelChangeExpiredBtn.onclick=closeChangeExpiredModal; el.changeExpiredBackdrop.onclick=closeChangeExpiredModal;
el.confirmChangeExpiredBtn.onclick=async()=>{
  const newPass=el.changeExpiredNewPass.value;
  if(!newPass) return setMsg(el.changeExpiredMsg,"Please enter the new password.","err");
  const rec=state.records.find(r=>r.id===state.changeExpiredEntityId);
  if(!rec) return;
  setMsg(el.changeExpiredMsg,"Checking page…","");
  try {
    const check=await chrome.runtime.sendMessage({type:"CHECK_CHANGE_PASSWORD_PAGE"});
    if(!check?.isChangePage){el.changeExpiredWrongPage.classList.remove("hidden");setMsg(el.changeExpiredMsg,"");return;}
    el.changeExpiredWrongPage.classList.add("hidden");
    setMsg(el.changeExpiredMsg,"Filling fields…","");
    const fill=await chrome.runtime.sendMessage({type:"FILL_CHANGE_PASSWORD",oldPass:rec.password,newPass});
    if(fill?.ok){
      const idx=state.records.findIndex(r=>r.id===state.changeExpiredEntityId);
      if(idx>=0){state.records[idx]={...state.records[idx],password:newPass};await persistVault();renderEntityList();}
      closeChangeExpiredModal(); showStatus("Password changed and saved.","success");
    } else if(fill?.notOnPage){
      el.changeExpiredWrongPage.classList.remove("hidden"); setMsg(el.changeExpiredMsg,"");
    } else { setMsg(el.changeExpiredMsg,fill?.error||"Could not fill fields.","err"); }
  } catch(e){ setMsg(el.changeExpiredMsg,"Error: "+e.message,"err"); }
};

// ── PIN system ────────────────────────────────────────────────────────────────
function requirePin(callback){
  state.pinCallback=callback;
  el.pinInput.value=""; setMsg(el.pinMsg,""); el.pinLockoutBar.classList.add("hidden");
  el.pinModal.classList.remove("hidden");
  checkLockout("pinAttempts").then(({locked,remainingMs})=>{
    if(locked){el.confirmPinBtn.disabled=true;startCountdown(remainingMs,el.pinCountdown,el.pinLockoutBar,()=>el.confirmPinBtn.disabled=false);}
  });
  setTimeout(()=>el.pinInput.focus(),80);
}
function closePinModal(){el.pinModal.classList.add("hidden");state.pinCallback=null;state.lockoutTimers.forEach(clearInterval);}
el.cancelPinBtn.onclick=closePinModal; el.pinModalBackdrop.onclick=closePinModal;
el.confirmPinBtn.onclick=async()=>{
  const {locked,remainingMs}=await checkLockout("pinAttempts");
  if(locked){el.confirmPinBtn.disabled=true;startCountdown(remainingMs,el.pinCountdown,el.pinLockoutBar,()=>el.confirmPinBtn.disabled=false);return;}
  const pin=el.pinInput.value;
  if(!pin) return setMsg(el.pinMsg,"Enter your PIN.","err");
  const {settings}=await getLocal(["settings"]);
  const entered=await hashPin(pin);
  if(entered!==settings?.actionPinHash){
    const data=await recordFailedAttempt("pinAttempts");
    if(data.lockedUntil>Date.now()){el.confirmPinBtn.disabled=true;startCountdown(data.lockedUntil-Date.now(),el.pinCountdown,el.pinLockoutBar,()=>el.confirmPinBtn.disabled=false);}
    return setMsg(el.pinMsg,`Incorrect PIN.${5-data.count>0?" "+(5-data.count)+" remaining.":""}` ,"err");
  }
  await clearAttempts("pinAttempts");
  const cb=state.pinCallback; closePinModal(); if(cb) cb();
};
el.pinInput.onkeydown=e=>{if(e.key==="Enter") el.confirmPinBtn.click();};

// ── Settings ──────────────────────────────────────────────────────────────────
function renderSettings(){
  const s=state.settings;
  // Update 7: only 2 options
  el.autoLockSelect.value=String(s.autoLockMinutes??-1);
  // Master password is always ON — show permanently
  el.protectionSubtext.textContent="On";
  el.protectionSubtext.className="pill-badge on";
  el.toggleProtectionBtn.textContent="Change";
  const cpRow=el.changePasswordToggleRow; if(cpRow) cpRow.style.display="";
  const pinOn=s.actionPinEnabled;
  el.pinSubtext.textContent=pinOn?"On":"Off"; el.pinSubtext.className="pill-badge "+(pinOn?"on":"off");
  el.togglePinBtn.textContent=pinOn?"Manage":"Enable";
  el.pinSetupFields.classList.add("hidden"); el.pinVerifyFields.classList.add("hidden"); el.pinLocksPanel.classList.add("hidden");
  if(pinOn){ const locks=s.actionPinLocks||{}; el.pinLockEye.checked=!!locks.eye; el.pinLockEdit.checked=!!locks.edit; el.pinLockDelete.checked=!!locks.delete; el.pinLockChangeExpired.checked=!!locks.changeExpired; }
}

// Update 1: Opening each settings section closes others
el.changePasswordToggleRow.onclick=()=>{
  const open=!el.changePasswordSection.classList.contains("hidden");
  // Close other panels first
  el.pinSetupFields.classList.add("hidden"); el.pinVerifyFields.classList.add("hidden"); el.pinLocksPanel.classList.add("hidden");
  el.changePasswordSection.classList.toggle("hidden",open);
  el.changePasswordArrow.classList.toggle("open",!open);
  hideAllCredentials();
};
el.changePinToggleRow.onclick=()=>{
  const open=!el.changePinSection.classList.contains("hidden");
  el.changePinSection.classList.toggle("hidden",open);
  el.changePinArrow.classList.toggle("open",!open);
};

el.autoLockSelect.onchange=async()=>{
  const m=parseInt(el.autoLockSelect.value,10);
  state.settings.autoLockMinutes=m;
  await saveSettings({autoLockMinutes:m});
  await new Promise(r => setTimeout(r, 50));
};

// Change button opens the change password section
el.toggleProtectionBtn.onclick=()=>{
  const open=!el.changePasswordSection.classList.contains("hidden");
  el.pinSetupFields.classList.add("hidden"); el.pinVerifyFields.classList.add("hidden"); el.pinLocksPanel.classList.add("hidden");
  el.changePasswordSection.classList.toggle("hidden",open);
  el.changePasswordArrow.classList.toggle("open",!open);
  hideAllCredentials();
};
el.savePasswordBtn.onclick=async()=>{
  const op=el.oldMasterPassword.value.trim(),np=el.newMasterPassword.value.trim(),nc=el.confirmMasterPassword.value.trim();
  if(!op) return setMsg(el.passwordMsg,"Enter current password.","err");
  const errors=validatePassword(np); if(errors.length) return setMsg(el.passwordMsg,errors[0],"err");
  if(np!==nc) return setMsg(el.passwordMsg,"New passwords don't match.","err");
  try{
    const{masterHash}=await getLocal(["masterHash"]);
    if(await fingerprint(op)!==masterHash) return setMsg(el.passwordMsg,"Old password is incorrect.","err");
    // Clear cached key so encryptJson derives fresh key from new password
    clearCachedKey();
    await setLocal({masterHash:await fingerprint(np),encryptedVault:await encryptJson(np,state.records)});
    await storeMasterPw(np);
    el.oldMasterPassword.value=el.newMasterPassword.value=el.confirmMasterPassword.value="";
    setMsg(el.passwordMsg,"Password updated.","ok");
  }catch(e){setMsg(el.passwordMsg,e.message,"err");}
};

// ── PIN settings ──────────────────────────────────────────────────────────────
el.togglePinBtn.onclick=()=>{
  const on=state.settings.actionPinEnabled;
  // Close other panels
  el.changePasswordSection.classList.add("hidden"); el.changePasswordArrow.classList.remove("open");
  if(!on){
    el.pinSetupFields.classList.remove("hidden"); el.pinVerifyFields.classList.add("hidden"); el.pinLocksPanel.classList.add("hidden");
  } else {
    el.pinSetupFields.classList.add("hidden"); el.pinLocksPanel.classList.add("hidden");
    el.managePinInput.value=""; setMsg(el.managePinMsg,""); el.managePinLockout.classList.add("hidden");
    el.pinVerifyFields.classList.remove("hidden");
    setTimeout(()=>el.managePinInput.focus(),80);
  }
  hideAllCredentials();
};
el.cancelManagePinBtn.onclick=()=>{ el.pinVerifyFields.classList.add("hidden"); el.managePinInput.value=""; };
el.verifyManagePinBtn.onclick=async()=>{
  const {locked,remainingMs}=await checkLockout("pinAttempts");
  if(locked){el.verifyManagePinBtn.disabled=true;startCountdown(remainingMs,el.managePinCountdown,el.managePinLockout,()=>el.verifyManagePinBtn.disabled=false);return;}
  const pin=el.managePinInput.value;
  if(!pin) return setMsg(el.managePinMsg,"Enter your PIN.","err");
  const {settings}=await getLocal(["settings"]);
  const entered=await hashPin(pin);
  if(entered!==settings?.actionPinHash){
    const data=await recordFailedAttempt("pinAttempts");
    if(data.lockedUntil>Date.now()){el.verifyManagePinBtn.disabled=true;startCountdown(data.lockedUntil-Date.now(),el.managePinCountdown,el.managePinLockout,()=>el.verifyManagePinBtn.disabled=false);}
    return setMsg(el.managePinMsg,"Incorrect PIN.","err");
  }
  await clearAttempts("pinAttempts");
  el.pinVerifyFields.classList.add("hidden"); el.pinLocksPanel.classList.remove("hidden");
  el.changePinSection.classList.add("hidden"); el.changePinArrow.classList.remove("open");
  el.changePinNewInput.value=""; el.changePinConfirmInput.value=""; setMsg(el.changePinMsg,"");
  state._managePinVerified=pin;
};
el.managePinInput.onkeydown=e=>{if(e.key==="Enter") el.verifyManagePinBtn.click();};

el.savePinBtn.onclick=async()=>{
  const pin=el.newPinInput.value, conf=el.confirmPinInput.value;
  if(!pin||pin.length<4) return setMsg(el.pinSetupMsg,"PIN must be at least 4 digits.","err");
  if(!/^\d+$/.test(pin)) return setMsg(el.pinSetupMsg,"PIN must contain digits only.","err");
  if(pin!==conf) return setMsg(el.pinSetupMsg,"PINs do not match.","err");
  const h=await hashPin(pin);
  await saveSettings({actionPinEnabled:true,actionPinHash:h,actionPinLocks:{eye:false,edit:false,delete:false,changeExpired:false}});
  await new Promise(r => setTimeout(r, 50)); // flush before possible close
  state.settings.actionPinEnabled=true; state.settings.actionPinHash=h;
  state.settings.actionPinLocks={eye:false,edit:false,delete:false,changeExpired:false};
  state.visibleCredIds.clear();
  el.newPinInput.value=""; el.confirmPinInput.value=""; setMsg(el.pinSetupMsg,"PIN set successfully.","ok");
  renderSettings(); renderEntityList();
};
[["pinLockEye","eye"],["pinLockEdit","edit"],["pinLockDelete","delete"],["pinLockChangeExpired","changeExpired"]].forEach(([elId,key])=>{
  el[elId].onchange=async()=>{
    const locks={...(state.settings.actionPinLocks||{}),[key]:el[elId].checked};
    state.settings.actionPinLocks=locks;
    renderEntityList(); // Apply immediately — don't wait for next interaction
    saveSettings({actionPinLocks:locks}).catch(()=>{}); // Save async, non-blocking
  };
});
el.savePinChangeBtn.onclick=async()=>{
  const np=el.changePinNewInput.value, nc=el.changePinConfirmInput.value;
  if(!np||np.length<4||!/^\d+$/.test(np)) return setMsg(el.changePinMsg,"New PIN must be 4+ digits.","err");
  if(np!==nc) return setMsg(el.changePinMsg,"PINs don't match.","err");
  const newH=await hashPin(np); await saveSettings({actionPinHash:newH}); state.settings.actionPinHash=newH;
  el.changePinNewInput.value=el.changePinConfirmInput.value=""; state._managePinVerified=np;
  setMsg(el.changePinMsg,"PIN updated.","ok");
};
el.disablePinBtn.onclick=async()=>{
  await saveSettings({actionPinEnabled:false,actionPinHash:null,actionPinLocks:{eye:false,edit:false,delete:false,changeExpired:false}});
  await new Promise(r => setTimeout(r, 50)); // flush
  state.settings.actionPinEnabled=false; state.settings.actionPinHash=null;
  state.visibleCredIds.clear(); el.pinLocksPanel.classList.add("hidden"); state._managePinVerified=null;
  renderSettings(); renderEntityList();
};

// ── Excel ─────────────────────────────────────────────────────────────────────
async function updateLinkedFileUI(){
  try{const name=await getLinkedFileName();if(name){el.linkedFileName.textContent=name;el.linkedFileInfo.classList.remove("hidden");}else el.linkedFileInfo.classList.add("hidden");}
  catch{el.linkedFileInfo.classList.add("hidden");}
}
async function checkExcelSyncIndicator() {
  try {
    const handle = await idbGet("linkedExcelHandle").catch(()=>null);
    if (!handle) return;
    const file = await handle.getFile().catch(()=>null);
    if (!file) return;
    const {lastSyncAt} = await getLocal(["lastSyncAt"]);
    if (!lastSyncAt) return;
    if (file.lastModified > new Date(lastSyncAt).getTime()) {
      if (el.excelSyncBadge) el.excelSyncBadge.classList.remove("hidden");
    }
  } catch { }
}
el.linkExcelBtn.onclick=async()=>{
  setMsg(el.excelMsg,"Select your Excel file…");
  try{const{records,name}=await linkFile();state.records=mergeByGstin(state.records,records);await persistVault();renderEntityList();el.linkedFileName.textContent=name;el.linkedFileInfo.classList.remove("hidden");setMsg(el.excelMsg,`Linked: ${name}. ${records.length} records loaded.`,"ok");}
  catch(e){if(e.name==="AbortError")setMsg(el.excelMsg,"Cancelled.");else setMsg(el.excelMsg,"Link failed: "+e.message,"err");}
};
el.refreshFromExcelBtn.onclick=async()=>{
  if(el.excelSyncBadge) el.excelSyncBadge.classList.add("hidden");
  setMsg(el.excelMsg,"Refreshing…");
  try{const r=await refreshFromLinked();state.records=mergeByGstin(state.records,r);await persistVault();renderEntityList();setMsg(el.excelMsg,`Refreshed. ${r.length} records loaded.`,"ok");}
  catch(e){setMsg(el.excelMsg,"Refresh failed: "+e.message,"err");}
};
el.syncToExcelBtn.onclick=async()=>{
  if(state.records.length===0){
    setMsg(el.excelMsg,"⚠️ No entities in extension. Sync blocked to protect Excel data.","err");
    return;
  }
  setMsg(el.excelMsg,"Saving to Excel…");
  try{await syncToLinked(state.records);setMsg(el.excelMsg,"Excel updated.","ok");}
  catch(e){setMsg(el.excelMsg,"Sync failed: "+e.message,"err");}
};el.unlinkFileBtn.onclick=async()=>{await unlinkFile();el.linkedFileInfo.classList.add("hidden");setMsg(el.excelMsg,"File unlinked.");};
function mergeByGstin(existing,incoming){
  const map=new Map(existing.map(r=>[r.gstin,r]));
  for(const r of incoming){if(!r.gstin)continue;if(map.has(r.gstin))map.set(r.gstin,{...map.get(r.gstin),...r,id:map.get(r.gstin).id});else map.set(r.gstin,r);}
  return [...map.values()];
}

// ── Backup — encrypted export ─────────────────────────────────────────────────
el.exportBackupBtn.onclick=()=>{
  el.backupExportPassword.value=""; el.backupExportPasswordConfirm.value=""; setMsg(el.backupExportMsg,"");
  el.backupExportModal.classList.remove("hidden");
  setTimeout(()=>el.backupExportPassword.focus(),80);
};
el.cancelBackupExportBtn.onclick=()=>el.backupExportModal.classList.add("hidden");
el.backupExportBackdrop.onclick=()=>el.backupExportModal.classList.add("hidden");
el.confirmBackupExportBtn.onclick=async()=>{
  const pw=el.backupExportPassword.value, pw2=el.backupExportPasswordConfirm.value;
  const errors=validatePassword(pw); if(errors.length) return setMsg(el.backupExportMsg,errors[0],"err");
  if(pw!==pw2) return setMsg(el.backupExportMsg,"Passwords don't match.","err");
  try{
    const encrypted=await encryptBackup(pw,state.records);
    const payload={version:5,encrypted:true,...encrypted};
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
    const a=Object.assign(document.createElement("a"),{href:url,download:`GST_Backup_${new Date().toISOString().slice(0,10)}.json`});
    document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(()=>URL.revokeObjectURL(url),1000);
    el.backupExportModal.classList.add("hidden"); setMsg(el.backupMsg,"Encrypted backup downloaded.","ok");
  }catch(e){setMsg(el.backupExportMsg,"Export failed: "+e.message,"err");}
};

el.backupImportInput.onchange=async e=>{
  const file=e.target.files[0]; if(!file) return;
  try{
    const data=JSON.parse(await file.text());
    if(data.encrypted){
      state.pendingImportEncrypted=data;
      el.backupImportPassword.value=""; setMsg(el.backupImportPasswordMsg,"");
      el.backupImportPasswordModal.classList.remove("hidden");
    } else {
      const records=data.records||data;
      if(!Array.isArray(records)) throw new Error("Invalid backup file.");
      state.pendingImportRecords=records;
      el.importRecordCount.textContent=records.length;
      el.importConfirmModal.classList.remove("hidden");
    }
  }catch(e){setMsg(el.backupMsg,"Import failed: "+e.message,"err");}
  e.target.value="";
};
el.cancelBackupImportPasswordBtn.onclick=()=>{el.backupImportPasswordModal.classList.add("hidden");state.pendingImportEncrypted=null;};
el.backupImportPasswordBackdrop.onclick=()=>{el.backupImportPasswordModal.classList.add("hidden");state.pendingImportEncrypted=null;};
el.confirmBackupImportPasswordBtn.onclick=async()=>{
  const pw=el.backupImportPassword.value;
  if(!pw) return setMsg(el.backupImportPasswordMsg,"Enter the backup password.","err");
  try{
    const records=await decryptBackup(pw,state.pendingImportEncrypted);
    state.pendingImportEncrypted=null; el.backupImportPasswordModal.classList.add("hidden");
    state.pendingImportRecords=records;
    el.importRecordCount.textContent=records.length;
    el.importConfirmModal.classList.remove("hidden");
  }catch(e){setMsg(el.backupImportPasswordMsg,e.message.includes("tamper")?e.message:"Wrong password or corrupted file.","err");}
};
el.cancelImportBtn.onclick=()=>{el.importConfirmModal.classList.add("hidden");state.pendingImportRecords=null;};
el.importConfirmBackdrop.onclick=()=>{el.importConfirmModal.classList.add("hidden");state.pendingImportRecords=null;};
el.confirmImportBtn.onclick=async()=>{
  const records=state.pendingImportRecords; if(!records) return;
  state.records=records.map(r=>({...r,id:r.id||genId()}));
  await persistVault(); renderEntityList();
  el.importConfirmModal.classList.add("hidden"); state.pendingImportRecords=null;
  setMsg(el.backupMsg,`${records.length} records restored.`,"ok");
};

// ── Clear Vault (Update 3) ────────────────────────────────────────────────────
el.clearVaultBtn.onclick=()=>{ el.clearVaultModal.classList.remove("hidden"); };
el.cancelClearVaultBtn.onclick=()=>el.clearVaultModal.classList.add("hidden");
el.clearVaultBackdrop.onclick=()=>el.clearVaultModal.classList.add("hidden");
el.quickBackupBeforeClearBtn.onclick=()=>{ el.clearVaultModal.classList.add("hidden"); el.exportBackupBtn.click(); };
el.confirmClearVaultBtn.onclick=()=>{
  el.clearVaultModal.classList.add("hidden");
  if (!state.protectionEnabled) {
    // No master password — clear directly
    doClearVault();
  } else {
    el.clearVaultPassword.value=""; setMsg(el.clearVaultPasswordMsg,"");
    el.clearVaultPasswordModal.classList.remove("hidden");
    setTimeout(()=>el.clearVaultPassword.focus(),80);
  }
};
el.cancelClearVaultPasswordBtn.onclick=()=>el.clearVaultPasswordModal.classList.add("hidden");
el.clearVaultPasswordBackdrop.onclick=()=>el.clearVaultPasswordModal.classList.add("hidden");
el.confirmClearVaultPasswordBtn.onclick=async()=>{
  const pw=el.clearVaultPassword.value;
  if(!pw) return setMsg(el.clearVaultPasswordMsg,"Enter your master password.","err");
  try{
    const{masterHash}=await getLocal(["masterHash"]);
    if(await fingerprint(pw)!==masterHash) return setMsg(el.clearVaultPasswordMsg,"Incorrect password.","err");
    el.clearVaultPasswordModal.classList.add("hidden");
    await doClearVault();
  }catch(e){setMsg(el.clearVaultPasswordMsg,"Error: "+e.message,"err");}
};
async function doClearVault(){
  state.records=[]; state.visibleCredIds.clear();
  await persistVault();
  // Clear session cache
  try { await chrome.storage.session.remove(["lastSyncAt"]); } catch {}
  renderEntityList(); showStatus("Vault cleared. All entity records deleted.","success");
}

// ── Background messages ───────────────────────────────────────────────────────
function bindBackgroundMessages(){
  chrome.runtime.onMessage.addListener(msg=>{
    if(msg?.type==="STATUS_UPDATE") showStatus(msg.payload?.message,msg.payload?.tone);
    if(msg?.type==="AUTO_LOCKED") { clearCachedKey(); hideAllCredentials(); showView("unlock"); }
  });
}

// ── Status ────────────────────────────────────────────────────────────────────
function showStatus(message,tone="info"){
  const tones=["info","success","error","warning"];
  [el.statusDot,el.statusDot2].forEach(d=>{if(!d)return;tones.forEach(t=>d.classList.toggle(t,t===tone));d.title=message||"";});
  if(el.statusText) el.statusText.textContent=message||"";
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function setMsg(elem,text,type=""){elem.textContent=text;elem.className="form-msg"+(type?" "+type:"");}
function genId(){return "ent-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);}
function esc(s){return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
