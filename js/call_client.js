/**
 * Client-side Telegram caregiver call pairing helper (local-only storage, zero secrets).
 * Works safely in both browser and Node tests.
 */

export const TELEGRAM_CODE_KEY = "sahay_telegram_code_v1";
export const TELEGRAM_LAST_CALL_KEY = "sahay_telegram_last_call_v1";
export const CLIENT_CALL_COOLDOWN_MS = 30_000;

const PAIRING_CODE_RE = /^(-?\d{1,20})-([A-Z2-7]{8})$/;

function getSafeStorage() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage block
  }
  return null;
}

export function normalizePairingCode(raw) {
  return String(raw || "").trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidPairingCodeFormat(raw) {
  return PAIRING_CODE_RE.test(normalizePairingCode(raw));
}

export function loadTelegramCode() {
  const store = getSafeStorage();
  if (!store) return "";
  try {
    const saved = normalizePairingCode(store.getItem(TELEGRAM_CODE_KEY) || "");
    return isValidPairingCodeFormat(saved) ? saved : "";
  } catch {
    return "";
  }
}

export function saveTelegramCode(raw) {
  const clean = normalizePairingCode(raw);
  if (!isValidPairingCodeFormat(clean)) return { ok: false, code: "" };
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(TELEGRAM_CODE_KEY, clean);
    } catch {
      // Ignore quota
    }
  }
  return { ok: true, code: clean };
}

export function clearTelegramCode() {
  const store = getSafeStorage();
  if (store) {
    try {
      store.removeItem(TELEGRAM_CODE_KEY);
      store.removeItem(TELEGRAM_LAST_CALL_KEY);
    } catch {
      // Ignore
    }
  }
}

export function loadLastCallAt() {
  const store = getSafeStorage();
  if (!store) return 0;
  try {
    const n = Number(store.getItem(TELEGRAM_LAST_CALL_KEY) || 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveLastCallAt(ts) {
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(TELEGRAM_LAST_CALL_KEY, String(Number(ts) || 0));
    } catch {
      // Ignore
    }
  }
}

export function getCooldownRemainingSec(lastSentAt = 0, now = Date.now()) {
  if (!lastSentAt) return 0;
  const elapsed = now - lastSentAt;
  if (elapsed >= CLIENT_CALL_COOLDOWN_MS) return 0;
  return Math.ceil((CLIENT_CALL_COOLDOWN_MS - elapsed) / 1000);
}

/**
 * Send a fixed call notification via /api/call.
 * Never throws; returns structured status so UI displays honest Bangla feedback.
 */
export async function sendPhoneCall({
  code,
  type = "call",
  test = false,
  painPart = "",
  painLevel = "",
  fetcher = (...args) => fetch(...args),
  now = Date.now(),
} = {}) {
  const cleanCode = normalizePairingCode(code);
  if (!isValidPairingCodeFormat(cleanCode)) {
    return { ok: false, reason: "no_code" };
  }
  if (!test) {
    const waitSec = getCooldownRemainingSec(loadLastCallAt(), now);
    if (waitSec > 0) {
      return { ok: false, reason: "cooldown", retryAfterSec: waitSec };
    }
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, reason: "offline" };
  }
  try {
    const res = await fetcher("/api/call", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: cleanCode, type, test, painPart, painLevel }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) {
      if (!test) saveLastCallAt(now);
      return { ok: true, sent: true };
    }
    if (res.status === 429 && data?.reason === "cooldown") {
      return { ok: false, reason: "cooldown", retryAfterSec: Number(data.retryAfterSec) || 30 };
    }
    if (res.status === 400 && data?.reason === "invalid_code") {
      return { ok: false, reason: "invalid_code" };
    }
    return { ok: false, reason: data?.reason || "failed" };
  } catch {
    return { ok: false, reason: "network_error" };
  }
}
