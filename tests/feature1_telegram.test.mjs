import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  base32Encode,
  createPairingCode,
  verifyPairingCode,
  buildFixedAlertMessage,
} from "../api/_pairing.mjs";
import telegramHandler from "../api/telegram.mjs";
import callHandler, { resetCallRateLimitsForTest } from "../api/call.mjs";
import {
  isValidPairingCodeFormat,
  normalizePairingCode,
  getCooldownRemainingSec,
  sendPhoneCall,
} from "../js/call_client.js";

function run(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`PASS: ${name}`))
    .catch((err) => {
      console.error(`FAIL: ${name}`);
      throw err;
    });
}

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(k, v) { this.headers[k] = v; },
    end(payload) { this.body = payload; },
    json() { return JSON.parse(this.body || "{}"); },
  };
}

await run("Pairing code uses HMAC-SHA256 base32 (8 chars) and rejects tampered codes", () => {
  assert.equal(base32Encode(Buffer.from("fo")), "MZXQ");
  const secret = "test-pair-secret-123456";
  const code = createPairingCode(987654321, secret);
  assert.match(code, /^987654321-[A-Z2-7]{8}$/);
  assert.equal(isValidPairingCodeFormat(code), true);
  assert.equal(isValidPairingCodeFormat(code.toLowerCase()), true);
  assert.equal(normalizePairingCode(`  ${code.toLowerCase()} `), code);

  assert.deepEqual(verifyPairingCode(code, secret), { valid: true, chatId: "987654321" });
  // Negative group chatId supported
  const groupCode = createPairingCode(-100123456, secret);
  assert.deepEqual(verifyPairingCode(groupCode, secret), { valid: true, chatId: "-100123456" });
  // Tampered signature / wrong secret / malformed input rejected
  const tampered = code.slice(0, -1) + (code.endsWith("A") ? "B" : "A");
  assert.deepEqual(verifyPairingCode(tampered, secret), { valid: false, chatId: null });
  assert.deepEqual(verifyPairingCode(code, "wrong-secret"), { valid: false, chatId: null });
  assert.deepEqual(verifyPairingCode("not-a-code", secret), { valid: false, chatId: null });
});

await run("Fixed alert messages strictly ignore free text and map pain/breathing codes", () => {
  const fixedNow = new Date("2026-12-29T10:55:00Z");
  assert.match(buildFixedAlertMessage({ type: "call", now: fixedNow }), /^🔔 রোগী ডাকছেন \(/);
  assert.match(buildFixedAlertMessage({ test: true, now: fixedNow }), /^🔔 পরীক্ষামূলক ডাক/);
  assert.match(buildFixedAlertMessage({ type: "breathing", now: fixedNow }), /শ্বাস নিতে কষ্ট হচ্ছে/);
  assert.match(
    buildFixedAlertMessage({ type: "pain", painPart: "stomach", painLevel: "severe", now: fixedNow }),
    /পেটে খুব বেশি ব্যথা করছে/
  );
  // Unknown pain keys fall back cleanly to generic fixed message (no raw injection!)
  const injected = buildFixedAlertMessage({ type: "pain", painPart: "<script>", painLevel: "DROP", now: fixedNow });
  assert.equal(injected.includes("script"), false);
  assert.equal(injected.includes("DROP"), false);
  assert.match(injected, /রোগীর ব্যথা করছে/);
});

await run("/api/telegram verifies secret_token header and sends pairing code on /start", async () => {
  const prevEnv = {
    t: process.env.TELEGRAM_BOT_TOKEN,
    p: process.env.PAIR_SECRET,
    w: process.env.TELEGRAM_WEBHOOK_SECRET,
  };
  const origFetch = globalThis.fetch;
  const sent = [];
  process.env.TELEGRAM_BOT_TOKEN = "dummy-bot-token";
  process.env.PAIR_SECRET = "dummy-pair-secret";
  process.env.TELEGRAM_WEBHOOK_SECRET = "dummy-webhook-secret";
  globalThis.fetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ ok: true }) };
  };

  try {
    // Missing/wrong secret token -> 401, sends nothing
    const badRes = createMockRes();
    await telegramHandler(
      { method: "POST", headers: { "x-telegram-bot-api-secret-token": "wrong" }, body: { message: { chat: { id: 42 }, text: "/start" } } },
      badRes
    );
    assert.equal(badRes.statusCode, 401);
    assert.equal(sent.length, 0);

    // Valid secret + /start -> 200, replies with exact HMAC pairing code
    const okRes = createMockRes();
    await telegramHandler(
      { method: "POST", headers: { "x-telegram-bot-api-secret-token": "dummy-webhook-secret" }, body: { message: { chat: { id: 42 }, text: "/start" } } },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].body.chat_id, 42);
    assert.equal(sent[0].body.text.includes(createPairingCode(42, "dummy-pair-secret")), true);
  } finally {
    globalThis.fetch = origFetch;
    if (prevEnv.t === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = prevEnv.t;
    if (prevEnv.p === undefined) delete process.env.PAIR_SECRET; else process.env.PAIR_SECRET = prevEnv.p;
    if (prevEnv.w === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET; else process.env.TELEGRAM_WEBHOOK_SECRET = prevEnv.w;
  }
});

await run("/api/call rejects invalid codes, enforces 30s cooldown, ignores free text, sends fixed alert", async () => {
  resetCallRateLimitsForTest();
  const prevEnv = { t: process.env.TELEGRAM_BOT_TOKEN, p: process.env.PAIR_SECRET };
  const origFetch = globalThis.fetch;
  const sent = [];
  process.env.TELEGRAM_BOT_TOKEN = "dummy-bot-token";
  process.env.PAIR_SECRET = "dummy-pair-secret";
  globalThis.fetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ ok: true }) };
  };

  try {
    // Bad code -> 400, sends nothing
    const badRes = createMockRes();
    await callHandler(
      { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: { code: "42-AAAAAAAA", text: "hacked" } },
      badRes
    );
    assert.equal(badRes.statusCode, 400);
    assert.equal(sent.length, 0);

    // Valid code -> 200, ignores browser free text
    const validCode = createPairingCode(42, "dummy-pair-secret");
    const okRes = createMockRes();
    await callHandler(
      { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: { code: validCode, text: "arbitrary free text" } },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].body.text.includes("arbitrary"), false);
    assert.match(sent[0].body.text, /রোগী ডাকছেন/);

    // Immediate second call -> 429 cooldown
    const cdRes = createMockRes();
    await callHandler(
      { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: { code: validCode } },
      cdRes
    );
    assert.equal(cdRes.statusCode, 429);
    assert.equal(cdRes.json().reason, "cooldown");
    assert.equal(sent.length, 1);

    // Test call bypasses cooldown cleanly
    const testRes = createMockRes();
    await callHandler(
      { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: { code: validCode, test: true } },
      testRes
    );
    assert.equal(testRes.statusCode, 200);
    assert.equal(sent.length, 2);
  } finally {
    globalThis.fetch = origFetch;
    if (prevEnv.t === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = prevEnv.t;
    if (prevEnv.p === undefined) delete process.env.PAIR_SECRET; else process.env.PAIR_SECRET = prevEnv.p;
  }
});

await run("call_client handles cooldown, missing code, and offline/network failures cleanly", async () => {
  assert.equal(getCooldownRemainingSec(1000, 11000), 20);
  assert.equal(getCooldownRemainingSec(1000, 32000), 0);
  const noCode = await sendPhoneCall({ code: "" });
  assert.equal(noCode.ok, false);
  assert.equal(noCode.reason, "no_code");
  const code = createPairingCode(123, "abc");
  const failed = await sendPhoneCall({
    code,
    test: true,
    fetcher: async () => { throw new Error("offline"); },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, "network_error");
});

await run("Telegram pairing code syncs to users/{uid}/data/telegram and survives history clear", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const fbSrc = fs.readFileSync(path.join(root, "js", "firebase_sync.js"), "utf-8");
  assert.equal(fbSrc.includes('userDocRef(db, fs, uid, "telegram")'), true);
  assert.equal(fbSrc.includes("export async function pushUserTelegramCode"), true);
  assert.equal(fbSrc.includes("export async function clearUserTelegramCode"), true);

  // clearUserCloudData must NOT delete users/{uid}/data/telegram (only explicit remove button deletes it)
  const clearBlock = fbSrc.slice(fbSrc.indexOf("export async function clearUserCloudData"));
  assert.equal(clearBlock.includes('"telegram"'), false);
});

console.log("\nAll Feature 1 (Telegram Call) tests passed!");
