// content.js — GST portal: login fill + change-password fill

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "FILL_GST_LOGIN") {
    fillGstLogin(message.payload).then(sendResponse).catch(e => sendResponse({ ok:false, error:e.message }));
    return true;
  }
  if (message?.type === "CHECK_CHANGE_PASSWORD_PAGE") {
    sendResponse({ isChangePage: isChangePasswordPage() });
    return true;
  }
  if (message?.type === "FILL_CHANGE_PASSWORD") {
    fillChangePassword(message.oldPass, message.newPass)
      .then(sendResponse).catch(e => sendResponse({ ok:false, error:e.message }));
    return true;
  }
});

// ── Login fill ────────────────────────────────────────────────────────────────
async function fillGstLogin(entity) {
  const usernameField = findUsernameField();
  const passwordField = findPasswordField();
  if (!usernameField || !passwordField)
    return { ok:false, error:"Username or password field not found." };
  focusAndFill(usernameField, entity.username || "");
  await tick(60);
  focusAndFill(passwordField, entity.password || "");
  return { ok:true };
}

// ── Change password page detection ───────────────────────────────────────────
function isChangePasswordPage() {
  const pwFields = visiblePasswordFields();
  if (pwFields.length < 3) return false;
  const bodyText = (document.body.innerText || "").toLowerCase();
  return bodyText.includes("old password") || bodyText.includes("change password") ||
         bodyText.includes("current password") || window.location.href.toLowerCase().includes("change");
}

// ── Change password fill ──────────────────────────────────────────────────────
async function fillChangePassword(oldPass, newPass) {
  if (!isChangePasswordPage()) return { ok:false, notOnPage:true };

  const pwFields = visiblePasswordFields();
  if (pwFields.length < 3) return { ok:false, error:"Could not find all 3 password fields." };

  // Try to match by label, fallback to position
  let oldF = null, newF = null, confF = null;
  for (const f of pwFields) {
    const lbl = getFieldLabel(f).toLowerCase();
    if ((lbl.includes("old") || lbl.includes("current")) && !oldF)    oldF = f;
    else if ((lbl.includes("confirm") || lbl.includes("re-enter") || lbl.includes("reenter")) && !confF) confF = f;
    else if ((lbl.includes("new")) && !newF) newF = f;
  }
  if (!oldF)  oldF  = pwFields[0];
  if (!newF)  newF  = pwFields[1];
  if (!confF) confF = pwFields[2];

  focusAndFill(oldF,  oldPass);
  await tick(80);
  focusAndFill(newF,  newPass);
  await tick(80);
  focusAndFill(confF, newPass);
  return { ok:true };
}

function getFieldLabel(el) {
  if (el.id) {
    const lbl = document.querySelector(`label[for="${el.id}"]`);
    if (lbl) return lbl.innerText;
  }
  const parent = el.closest("div,td,li,section,p,span");
  if (parent) {
    const lbl = parent.querySelector("label,span,th,legend,p");
    if (lbl && lbl !== el) return lbl.innerText;
  }
  return el.placeholder || el.name || el.id || "";
}

// ── Field finders ─────────────────────────────────────────────────────────────
function findUsernameField() {
  const inputs = visibleInputs();
  const byAttr = inputs.find(el => matchesText(el, ["username","user name","userid","user id","loginid","login id","user_id"]));
  if (byAttr) return byAttr;
  return inputs.filter(el => ["text","email","tel","search",""].includes((el.type||"").toLowerCase()))[0] || null;
}
function findPasswordField() {
  const inputs = visibleInputs();
  return inputs.find(el => (el.type||"").toLowerCase() === "password") ||
         inputs.find(el => matchesText(el, ["password","pass word","passwd"])) || null;
}
function visiblePasswordFields() {
  return [...document.querySelectorAll('input[type="password"]')].filter(el => isVisible(el) && !el.disabled && !el.readOnly);
}
function visibleInputs() {
  return [...document.querySelectorAll("input")].filter(el => isVisible(el) && !el.disabled && !el.readOnly);
}
function matchesText(el, terms) {
  const text = [el.id,el.name,el.getAttribute("placeholder"),el.getAttribute("aria-label"),el.labels?.[0]?.innerText]
    .filter(Boolean).join(" ").toLowerCase();
  return terms.some(t => text.includes(t));
}
function isVisible(el) {
  const s = window.getComputedStyle(el), r = el.getBoundingClientRect();
  return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0;
}

// ── Fill helper ───────────────────────────────────────────────────────────────
function focusAndFill(el, value) {
  el.focus();
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  setter ? setter.call(el, "") : (el.value = "");
  el.dispatchEvent(new Event("input",  { bubbles:true }));
  el.dispatchEvent(new Event("change", { bubbles:true }));
  setter ? setter.call(el, value) : (el.value = value);
  el.dispatchEvent(new Event("input",  { bubbles:true }));
  el.dispatchEvent(new Event("change", { bubbles:true }));
  el.dispatchEvent(new KeyboardEvent("keydown", { bubbles:true, cancelable:true }));
  el.dispatchEvent(new KeyboardEvent("keyup",   { bubbles:true, cancelable:true }));
  el.blur();
}
function tick(ms) { return new Promise(r => setTimeout(r, ms)); }
