// storage.js — GST Login Helper v5
const DEFAULT_SETTINGS = {
  retryIfFieldsNotFound: true,
  rememberLastEntity: true,
  theme: "light",
  autoLockMinutes: -1,
  actionPinEnabled: false,
  actionPinHash: null,
  actionPinLocks: { eye: false, edit: false, delete: false, changeExpired: false },
};

export async function getLocal(keys)   { return chrome.storage.local.get(keys); }
export async function setLocal(values) { return chrome.storage.local.set(values); }

export async function getSession(keys) {
  try { return await chrome.storage.session.get(keys); }
  catch { return chrome.storage.local.get(keys); }
}
export async function setSession(values) {
  try { return await chrome.storage.session.set(values); }
  catch { return chrome.storage.local.set(values); }
}
export async function clearSession(keys) {
  try { await chrome.storage.session.remove(keys); }
  catch { await chrome.storage.local.remove(keys); }
}
export async function clearAllSession() {
  try { await chrome.storage.session.clear(); }
  catch {}
}

export async function getSettings() {
  const { settings } = await getLocal(["settings"]);
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}
export async function saveSettings(patch) {
  const merged = { ...(await getSettings()), ...patch };
  await setLocal({ settings: merged });
  return merged;
}

export async function getState() {
  const local   = await getLocal(["initialized","encryptedVault","plainVault","masterHash","protectionEnabled","lastSyncAt","settings"]);
  const session = await getSession(["unlocked"]);
  return { ...local, ...session };
}

// Brute-force attempt tracking
export async function getAttempts(key)      { const d = await getLocal([key]); return d[key] || { count:0, lockedUntil:0 }; }
export async function setAttempts(key, val) { await setLocal({ [key]: val }); }
export async function clearAttempts(key)    { await setLocal({ [key]: { count:0, lockedUntil:0 } }); }
