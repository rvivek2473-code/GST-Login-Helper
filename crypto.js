// crypto.js — GST Login Helper v5
// Security: PBKDF2 750K iterations + pepper + chunked base64 + HMAC + CryptoKey cache

const PEPPER = "GST_LH_P3PP3R_2025_#!@$_SECURE_VAULT_KEY";

// ── CryptoKey cache — derive once on unlock, reuse for all operations ─────────
// CryptoKey objects cannot be extracted by scripts — safe to cache in memory.
let _cachedKey = null;
let _cachedSalt = null;

export function setCachedKey(key, saltBase64) { _cachedKey = key; _cachedSalt = saltBase64; }
export function clearCachedKey()              { _cachedKey = null; _cachedSalt = null; }

// ── Password validation ───────────────────────────────────────────────────────
export function validatePassword(pw) {
  const errors = [];
  if (!pw || pw.length < 8)      errors.push("At least 8 characters required");
  if (pw.length > 32)            errors.push("Maximum 32 characters");
  if (!/[A-Z]/.test(pw))        errors.push("At least one uppercase letter (A-Z)");
  if (!/[a-z]/.test(pw))        errors.push("At least one lowercase letter (a-z)");
  if (!/[0-9]/.test(pw))        errors.push("At least one number (0-9)");
  if (!/[^A-Za-z0-9]/.test(pw)) errors.push("At least one special character (!@#$%^&*)");
  if (/^(.)\1+$/.test(pw))      errors.push("Cannot be all the same character");
  return errors;
}

export function passwordStrength(pw) {
  if (!pw) return { level:0, label:"", color:"" };
  let score = 0;
  if (pw.length >= 8)  score++;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9].*[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 3) return { level:1, label:"Weak",        color:"#dc2626" };
  if (score <= 5) return { level:2, label:"Medium",      color:"#d97706" };
  if (score <= 6) return { level:3, label:"Strong",      color:"#16a34a" };
  return              { level:4, label:"Very Strong",  color:"#15803d" };
}

// ── Base64 helpers (chunked — no stack overflow on large arrays) ──────────────
export function bytesToBase64(bytes) {
  const CHUNK = 8192;
  let result = "";
  for (let i = 0; i < bytes.length; i += CHUNK)
    result += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(result);
}
export function base64ToBytes(b64) {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

// ── Key derivation with pepper ─────────────────────────────────────────────────
export async function deriveKey(password, saltBase64, iterations = 750000) {
  const enc  = new TextEncoder();
  const km   = await crypto.subtle.importKey(
    "raw", enc.encode(password + PEPPER), { name:"PBKDF2" }, false, ["deriveKey"]
  );
  const salt = saltBase64 ? base64ToBytes(saltBase64) : crypto.getRandomValues(new Uint8Array(16));
  const key  = await crypto.subtle.deriveKey(
    { name:"PBKDF2", salt, iterations, hash:"SHA-256" },
    km, { name:"AES-GCM", length:256 }, false, ["encrypt","decrypt"]
  );
  return { key, saltBase64: bytesToBase64(salt) };
}

// ── HMAC helpers ──────────────────────────────────────────────────────────────
async function hmacSign(password, data) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(password + PEPPER + "_HMAC"),
    { name:"HMAC", hash:"SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return bytesToBase64(new Uint8Array(sig));
}
async function hmacVerify(password, data, sigBase64) {
  return (await hmacSign(password, data)) === sigBase64;
}

// ── Vault encryption — uses cached key if available (fast), derives if not ────
export async function encryptJson(password, data) {
  let key, saltBase64;
  if (_cachedKey && _cachedSalt) {
    // Reuse cached key — instant, no re-derivation
    key = _cachedKey; saltBase64 = _cachedSalt;
  } else {
    const derived = await deriveKey(password);
    key = derived.key; saltBase64 = derived.saltBase64;
    // Cache for future use
    _cachedKey = key; _cachedSalt = saltBase64;
  }
  const iv      = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const cipher  = await crypto.subtle.encrypt({ name:"AES-GCM", iv }, key, encoded);
  return { salt:saltBase64, iv:bytesToBase64(iv), cipher:bytesToBase64(new Uint8Array(cipher)), iterations:750000, v:2 };
}

export async function decryptJson(password, payload) {
  const iters = payload.iterations || 250000;
  let key;
  if (payload.v === 2 && _cachedKey && _cachedSalt === payload.salt) {
    // Use cached key if salt matches
    key = _cachedKey;
  } else if (!payload.v || payload.v < 2) {
    // Legacy vault without pepper
    const enc = new TextEncoder();
    const km  = await crypto.subtle.importKey("raw", enc.encode(password), { name:"PBKDF2" }, false, ["deriveKey"]);
    const salt = base64ToBytes(payload.salt);
    key = await crypto.subtle.deriveKey(
      { name:"PBKDF2", salt, iterations:iters, hash:"SHA-256" },
      km, { name:"AES-GCM", length:256 }, false, ["encrypt","decrypt"]
    );
  } else {
    const derived = await deriveKey(password, payload.salt, iters);
    key = derived.key;
    // Cache for future operations
    _cachedKey = key; _cachedSalt = payload.salt;
  }
  const plain = await crypto.subtle.decrypt(
    { name:"AES-GCM", iv:base64ToBytes(payload.iv) }, key, base64ToBytes(payload.cipher)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

// ── Backup encryption (always derives fresh — separate from vault key) ─────────
export async function encryptBackup(password, records) {
  const { key, saltBase64 } = await deriveKey(password);
  const iv      = crypto.getRandomValues(new Uint8Array(12));
  const payload = JSON.stringify({ version:5, exportedAt:new Date().toISOString(), records });
  const encoded = new TextEncoder().encode(payload);
  const cipher  = await crypto.subtle.encrypt({ name:"AES-GCM", iv }, key, encoded);
  const cipherB64 = bytesToBase64(new Uint8Array(cipher));
  const hmac = await hmacSign(password, cipherB64);
  return { salt:saltBase64, iv:bytesToBase64(iv), cipher:cipherB64, hmac, iterations:750000, v:2 };
}

export async function decryptBackup(password, payload) {
  if (payload.hmac) {
    const valid = await hmacVerify(password, payload.cipher, payload.hmac);
    if (!valid) throw new Error("Backup file has been tampered with or password is incorrect.");
  }
  const iters = payload.iterations || 500000;
  let key;
  if (!payload.v || payload.v < 2) {
    const enc = new TextEncoder();
    const km  = await crypto.subtle.importKey("raw", enc.encode(password), { name:"PBKDF2" }, false, ["deriveKey"]);
    key = await crypto.subtle.deriveKey(
      { name:"PBKDF2", salt:base64ToBytes(payload.salt), iterations:iters, hash:"SHA-256" },
      km, { name:"AES-GCM", length:256 }, false, ["encrypt","decrypt"]
    );
  } else {
    const derived = await deriveKey(password, payload.salt, iters);
    key = derived.key;
  }
  const plain = await crypto.subtle.decrypt(
    { name:"AES-GCM", iv:base64ToBytes(payload.iv) }, key, base64ToBytes(payload.cipher)
  );
  const full = JSON.parse(new TextDecoder().decode(plain));
  return full.records || full;
}

// ── Fingerprint (master password hash for verification) ───────────────────────
export async function fingerprint(password) {
  const enc    = new TextEncoder().encode("GST_LOGIN_HELPER|" + password + PEPPER);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  return bytesToBase64(new Uint8Array(digest));
}

// ── Action PIN hash ───────────────────────────────────────────────────────────
export async function hashPin(pin) {
  const enc    = new TextEncoder().encode("GST_ACTION_PIN|" + pin + PEPPER);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  return bytesToBase64(new Uint8Array(digest));
}
