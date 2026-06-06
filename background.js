// background.js — GST Login Helper v5
import { getSettings, setLocal } from "./storage.js";

const LOGIN_URL = "https://services.gst.gov.in/services/login";
const GST_HOSTS = new Set(["services.gst.gov.in", "www.gst.gov.in", "gst.gov.in"]);

chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await chrome.storage.local.get(["settings"]);
  if (!settings) {
    await chrome.storage.local.set({ settings: {
      retryIfFieldsNotFound: true,
      rememberLastEntity: true,
      theme: "light", autoLockMinutes: -1,
      actionPinEnabled: false, actionPinHash: null,
      actionPinLocks: { eye:false, edit:false, delete:false, changeExpired:false },
    }});
  }
});

// ── Auto-lock alarm ───────────────────────────────────────────────────────────
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "autoLock") {
    try { await chrome.storage.session.clear(); } catch {}
    chrome.runtime.sendMessage({ type: "AUTO_LOCKED" }).catch(() => {});
  }
});

// ── Popup close detection (port-based — reliable) ────────────────────────────
// When popup opens it connects a port. On disconnect (popup close) we check
// if autoLockMinutes === -2 and clear session if so.
chrome.runtime.onConnect.addListener(port => {
  if (port.name === "popup") {
    port.onDisconnect.addListener(async () => {
      try {
        const { settings } = await chrome.storage.local.get(["settings"]);
        if (settings?.autoLockMinutes === -2) {
          await chrome.storage.session.clear();
        }
      } catch {}
    });
  }
});

// ── Message router ────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "OPEN_AND_FILL":
        sendResponse(await openAndFill(message.payload));
        break;

      case "RESET_AUTO_LOCK": {
        // Only "on browser close" (-1) needs alarm handling
        // "on popup close" (-2) is handled by popup's beforeunload event
        await chrome.alarms.clear("autoLock");
        sendResponse({ ok:true });
        break;
      }

      case "CHECK_CHANGE_PASSWORD_PAGE": {
        const [tab] = await chrome.tabs.query({ active:true, currentWindow:true });
        if (!tab) { sendResponse({ isChangePage:false }); break; }
        try {
          const res = await chrome.tabs.sendMessage(tab.id, { type:"CHECK_CHANGE_PASSWORD_PAGE" });
          sendResponse(res);
        } catch { sendResponse({ isChangePage:false }); }
        break;
      }

      case "FILL_CHANGE_PASSWORD": {
        const [tab] = await chrome.tabs.query({ active:true, currentWindow:true });
        if (!tab) { sendResponse({ ok:false, error:"No active tab." }); break; }
        try {
          const res = await chrome.tabs.sendMessage(tab.id, {
            type:"FILL_CHANGE_PASSWORD", oldPass:message.oldPass, newPass:message.newPass
          });
          sendResponse(res);
        } catch(e) { sendResponse({ ok:false, error:e.message }); }
        break;
      }

      case "STATUS_UPDATE":
        chrome.runtime.sendMessage(message).catch(() => {});
        sendResponse({ ok:true });
        break;

      default:
        sendResponse({ ok:false, error:"Unknown message type" });
    }
  })().catch(err => {
    console.error("[bg]", err);
    sendResponse({ ok:false, error:err.message || "Unexpected error" });
  });
  return true;
});

// ── Core fill logic ───────────────────────────────────────────────────────────
async function openAndFill(entity) {
  const settings = await getSettings();
  notify("Checking GST login page…");

  const { tab, wasAlreadyOnPage } = await getOrOpenLoginTab();
  if (!tab) { notify("Could not open GST login page.", "error"); return { ok:false, error:"Could not open GST login page." }; }

  notify("Filling credentials…");
  let result = await runFillAttempt(tab.id, entity);
  if (result.ok) return handleSuccess(entity, settings);

  if (!settings.retryIfFieldsNotFound) { notify(result.error||"Could not fill credentials.", "error"); return result; }

  notify("Waiting for login form…", "warning");
  await delay(850);
  result = await runFillAttempt(tab.id, entity);
  if (result.ok) return handleSuccess(entity, settings);

  if (!wasAlreadyOnPage) {
    notify("Refreshing page…", "warning");
    await chrome.tabs.update(tab.id, { url:LOGIN_URL });
    await waitForTabComplete(tab.id);
    await delay(600);
    result = await runFillAttempt(tab.id, entity);
    if (result.ok) return handleSuccess(entity, settings);
  }

  notify("Could not detect login fields.", "error");
  return { ok:false, error:"Could not detect login fields. The portal layout may have changed." };
}

async function handleSuccess(entity, settings) {
  if (settings.rememberLastEntity && entity?.id) await setLocal({ lastUsedId:entity.id });
  notify("Credentials filled. Enter captcha manually.", "success");
  return { ok:true };
}

// ── Smart tab handling ────────────────────────────────────────────────────────
// If user is on gst.gov.in (but NOT the login page) → navigate current tab to login
// If user is NOT on gst portal at all → open new tab
async function getOrOpenLoginTab() {
  const [activeTab] = await chrome.tabs.query({ active:true, currentWindow:true });

  // Already on login page
  if (activeTab && isGstLoginUrl(activeTab.url || ""))
    return { tab:activeTab, wasAlreadyOnPage:true };

  // On GST portal but NOT login page → navigate current tab
  if (activeTab && isGstPortalUrl(activeTab.url || "")) {
    await chrome.tabs.update(activeTab.id, { url:LOGIN_URL });
    await waitForTabComplete(activeTab.id);
    return { tab:{ ...activeTab, url:LOGIN_URL }, wasAlreadyOnPage:false };
  }

  // Check any existing login tab
  const allTabs = await chrome.tabs.query({});
  const existing = allTabs.find(t => isGstLoginUrl(t.url || ""));
  if (existing) {
    await chrome.tabs.update(existing.id, { active:true });
    try { await chrome.windows.update(existing.windowId, { focused:true }); } catch {}
    return { tab:existing, wasAlreadyOnPage:true };
  }

  // Open new tab
  const newTab = await chrome.tabs.create({ url:LOGIN_URL, active:true });
  await waitForTabComplete(newTab.id);
  return { tab:newTab, wasAlreadyOnPage:false };
}

async function runFillAttempt(tabId, entity) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type:"FILL_GST_LOGIN", payload:entity });
    return res || { ok:false, error:"No response from page." };
  } catch(err) { return { ok:false, error:err.message||"Content script not ready." }; }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function isGstLoginUrl(url) {
  try {
    const p = new URL(url);
    return GST_HOSTS.has(p.hostname) && p.pathname.replace(/\/+$/, "") === "/services/login";
  } catch { return false; }
}
function isGstPortalUrl(url) {
  try { return GST_HOSTS.has(new URL(url).hostname); }
  catch { return false; }
}
function waitForTabComplete(tabId) {
  return new Promise(resolve => {
    const timeout  = setTimeout(() => { cleanup(); resolve(); }, 15000);
    const cleanup  = () => { clearTimeout(timeout); chrome.tabs.onUpdated.removeListener(listener); };
    const listener = (id, info) => { if (id === tabId && info.status === "complete") { cleanup(); resolve(); } };
    chrome.tabs.onUpdated.addListener(listener);
  });
}
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
function notify(message, tone = "info") {
  chrome.runtime.sendMessage({ type:"STATUS_UPDATE", payload:{ message, tone, at:Date.now() } }).catch(() => {});
}
