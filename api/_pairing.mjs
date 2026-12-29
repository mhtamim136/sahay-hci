/**
 * Shared Telegram pairing code & fixed-message helpers (pure Node, zero external deps).
 * Underscore-prefixed so Vercel does NOT expose this module as a serverless endpoint.
 */

import crypto from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const CODE_RE = /^(-?\d{1,20})-([A-Z2-7]{8})$/;
export const CALL_COOLDOWN_MS = 30_000;

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function computePairingSignature(chatId, secret) {
  if (!secret || typeof secret !== "string") {
    throw new Error("missing_pair_secret");
  }
  const hmac = crypto.createHmac("sha256", secret).update(String(chatId)).digest();
  return base32Encode(hmac).slice(0, 8);
}

export function createPairingCode(chatId, secret) {
  const idStr = String(chatId).trim();
  if (!/^-?\d{1,20}$/.test(idStr)) {
    throw new Error("invalid_chat_id");
  }
  const sig = computePairingSignature(idStr, secret);
  return `${idStr}-${sig}`;
}

export function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPairingCode(rawCode, secret) {
  if (typeof rawCode !== "string" || !secret || typeof secret !== "string") {
    return { valid: false, chatId: null };
  }
  const clean = rawCode.trim().toUpperCase();
  const match = clean.match(CODE_RE);
  if (!match) return { valid: false, chatId: null };
  const [, chatId, providedSig] = match;
  const expectedSig = computePairingSignature(chatId, secret);
  if (!timingSafeEqualStr(providedSig, expectedSig)) {
    return { valid: false, chatId: null };
  }
  return { valid: true, chatId };
}

/**
 * Closed allowlists for fixed Telegram alert text (browser NEVER sends free text).
 */
export const PAIN_PARTS_BN = Object.freeze({
  head: "মাথায়",
  neck: "গলায়",
  chest: "বুকে",
  stomach: "পেটে",
  back: "পিঠে",
  waist: "কোমরে",
  right_arm: "ডান হাতে",
  left_arm: "বাম হাতে",
  right_leg: "ডান পায়ে",
  left_leg: "বাম পায়ে",
});

export const PAIN_LEVELS_BN = Object.freeze({
  mild: "অল্প",
  moderate: "মাঝারি",
  severe: "খুব বেশি",
});

export function formatDhakaTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("bn-BD", {
      timeZone: "Asia/Dhaka",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

export function buildFixedAlertMessage({ type = "call", test = false, painPart = "", painLevel = "", now = new Date() } = {}) {
  const timeStr = formatDhakaTime(now);
  if (test) {
    return `🔔 পরীক্ষামূলক ডাক — সহায় সফলভাবে যুক্ত আছে (${timeStr})`;
  }
  if (type === "breathing") {
    return `🚨 রোগীর শ্বাস নিতে কষ্ট হচ্ছে! এখনই আসুন (${timeStr})`;
  }
  if (type === "pain") {
    const partBn = PAIN_PARTS_BN[painPart];
    const levelBn = PAIN_LEVELS_BN[painLevel];
    if (partBn && levelBn) {
      return `⚠️ রোগীর ${partBn} ${levelBn} ব্যথা করছে (${timeStr})`;
    }
    if (partBn) {
      return `⚠️ রোগীর ${partBn} ব্যথা করছে (${timeStr})`;
    }
    return `⚠️ রোগীর ব্যথা করছে (${timeStr})`;
  }
  return `🔔 রোগী ডাকছেন (${timeStr})`;
}
