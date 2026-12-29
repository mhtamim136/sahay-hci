/**
 * Vercel Serverless Function: /api/call (Send fixed emergency call alert to caregiver Telegram)
 *
 * Security:
 * - Zero database; validates `chatId-XXXXXXXX` via HMAC-SHA256 using `PAIR_SECRET`.
 * - Sends ONLY fixed Bengali messages from closed allowlists (never browser free text).
 * - Enforces IP rate limiting + 30-second cooldown per pairing code.
 */

import {
  CALL_COOLDOWN_MS,
  verifyPairingCode,
  buildFixedAlertMessage,
} from "./_pairing.mjs";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 15;
const UPSTREAM_TIMEOUT_MS = 6000;

const ipBuckets = new Map();
const codeCooldowns = new Map();

function checkRateLimit(ip, now = Date.now()) {
  const bucket = (ipBuckets.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (bucket.length >= RATE_LIMIT_MAX_REQ) {
    ipBuckets.set(ip, bucket);
    return false;
  }
  bucket.push(now);
  ipBuckets.set(ip, bucket);
  if (ipBuckets.size > 500) {
    for (const [k, list] of ipBuckets.entries()) {
      if (!list.length || now - list[list.length - 1] > RATE_LIMIT_WINDOW_MS) {
        ipBuckets.delete(k);
      }
    }
  }
  return true;
}

function checkCodeCooldown(chatId, now = Date.now()) {
  const last = codeCooldowns.get(chatId) || 0;
  const elapsed = now - last;
  if (last > 0 && elapsed < CALL_COOLDOWN_MS) {
    return { allowed: false, retryAfterSec: Math.ceil((CALL_COOLDOWN_MS - elapsed) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function markCodeSent(chatId, now = Date.now()) {
  codeCooldowns.set(chatId, now);
  if (codeCooldowns.size > 500) {
    for (const [k, ts] of codeCooldowns.entries()) {
      if (now - ts > CALL_COOLDOWN_MS * 2) codeCooldowns.delete(k);
    }
  }
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export function resetCallRateLimitsForTest() {
  ipBuckets.clear();
  codeCooldowns.clear();
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, reason: "method_not_allowed" });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN || "";
  const pairSecret = process.env.PAIR_SECRET || "";
  if (!botToken || !pairSecret) {
    return sendJson(res, 503, { ok: false, reason: "not_configured" });
  }

  const fwd = req.headers?.["x-forwarded-for"];
  const ip = (Array.isArray(fwd) ? fwd[0] : String(fwd || "unknown")).split(",")[0].trim();
  if (!checkRateLimit(ip)) {
    return sendJson(res, 429, { ok: false, reason: "rate_limited" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }

  const verified = verifyPairingCode(body?.code, pairSecret);
  if (!verified.valid) {
    return sendJson(res, 400, { ok: false, reason: "invalid_code" });
  }

  const isTest = Boolean(body?.test);
  if (!isTest) {
    const cd = checkCodeCooldown(verified.chatId);
    if (!cd.allowed) {
      return sendJson(res, 429, { ok: false, reason: "cooldown", retryAfterSec: cd.retryAfterSec });
    }
  }

  const alertText = buildFixedAlertMessage({
    type: body?.type === "breathing" || body?.type === "pain" ? body.type : "call",
    test: isTest,
    painPart: typeof body?.painPart === "string" ? body.painPart : "",
    painLevel: typeof body?.painLevel === "string" ? body.painLevel : "",
  });

  try {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: verified.chatId,
        text: alertText,
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!upstream.ok) {
      return sendJson(res, 502, { ok: false, reason: `telegram_${upstream.status}` });
    }
    const data = await upstream.json();
    if (!data?.ok) {
      return sendJson(res, 502, { ok: false, reason: "telegram_rejected" });
    }

    if (!isTest) markCodeSent(verified.chatId);
    return sendJson(res, 200, { ok: true, sent: true });
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return sendJson(res, 504, {
      ok: false,
      reason: isTimeout ? "timeout" : "network_error",
    });
  }
}
