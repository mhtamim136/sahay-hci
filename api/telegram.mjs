/**
 * Vercel Serverless Function: /api/telegram (Telegram Bot Webhook)
 *
 * Security:
 * - Verifies `X-Telegram-Bot-Api-Secret-Token` against `process.env.TELEGRAM_WEBHOOK_SECRET`.
 * - Reads `TELEGRAM_BOT_TOKEN` & `PAIR_SECRET` strictly from server-side `process.env`.
 * - Never stores chats in a database; replies with HMAC-signed pairing code `chatId-XXXXXXXX`.
 */

import { createPairingCode, timingSafeEqualStr } from "./_pairing.mjs";

const UPSTREAM_TIMEOUT_MS = 6000;

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function sendTelegramReply(token, chatId, text, fetcher = fetch) {
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const r = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  return r.ok;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, reason: "method_not_allowed" });
  }

  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET || "";
  const pairSecret = process.env.PAIR_SECRET || "";
  const botToken = process.env.TELEGRAM_BOT_TOKEN || "";

  if (!webhookSecret || !pairSecret || !botToken) {
    return sendJson(res, 503, { ok: false, reason: "not_configured" });
  }

  const providedHeader = req.headers?.["x-telegram-bot-api-secret-token"];
  const providedSecret = Array.isArray(providedHeader) ? providedHeader[0] : String(providedHeader || "");
  if (!timingSafeEqualStr(providedSecret, webhookSecret)) {
    return sendJson(res, 401, { ok: false, reason: "unauthorized" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }

  const msg = body?.message || body?.edited_message;
  const chatId = msg?.chat?.id;
  const text = typeof msg?.text === "string" ? msg.text.trim() : "";
  if (chatId == null || !text) {
    return sendJson(res, 200, { ok: true, ignored: true });
  }

  const cmd = text.split(/\s+/)[0].toLowerCase().split("@")[0];
  if (cmd !== "/start" && cmd !== "/code" && cmd !== "/help") {
    return sendJson(res, 200, { ok: true, ignored: true });
  }

  try {
    const code = createPairingCode(chatId, pairSecret);
    const reply =
      `সহায় (Sahay) — ফোনে ডাক যুক্ত করার কোড:\n\n` +
      `${code}\n\n` +
      `কীভাবে যুক্ত করবেন:\n` +
      `১. রোগীর ডিভাইসে সহায় খুলে ‘পরিচর্যাকারী’ চালু করুন।\n` +
      `২. সেটিংস → ‘অ্যাকাউন্ট ও ডেটা’ → ‘ফোনে ডাক (Telegram)’ ঘরে এই কোডটি লিখে সংরক্ষণ করুন।\n` +
      `৩. ‘পরীক্ষামূলক ডাক’ দিয়ে পরীক্ষা করুন।\n\n` +
      `জরুরি পরামর্শ: এই চ্যাটের নোটিফিকেশন জোরে রাখুন এবং Do Not Disturb-এ ছাড় দিন। ইন্টারনেট বা ফোন বন্ধ থাকলে ডাক পৌঁছাবে না, তাই রোগীর পাশে সাধারণ ঘণ্টা রাখুন।`;

    await sendTelegramReply(botToken, chatId, reply);
    return sendJson(res, 200, { ok: true });
  } catch {
    return sendJson(res, 502, { ok: false, reason: "telegram_send_failed" });
  }
}
