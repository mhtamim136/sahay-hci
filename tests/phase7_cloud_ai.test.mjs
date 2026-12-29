import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createEmptyModel,
  sanitizeWord,
  recordWordSequence,
  mergeNgramModels,
  sanitizeNgramModel,
  getPersonalBigramCount,
  BIGRAM_SEP,
  MAX_PERSONAL_BIGRAMS,
} from "../js/personal_model.js";
import { suggestLocal, mergeSuggestions } from "../js/predictor.js";
import { DEFAULT_SETTINGS, STORAGE_KEY, loadSettings, saveSettings, sanitizeSettings, computePatientStepDwell, GEMINI_CONSENT_VERSION } from "../js/storage.js";
import {
  getEffectiveAuthDomain,
  PROD_APP_DOMAIN,
  loadCachedAuthProfile,
  saveCachedAuthProfile,
  clearCachedAuthProfile,
} from "../js/firebase_sync.js";
import { buildSettingsRows } from "../js/layout.js";
import geminiHandler, {
  sanitizeLastWords,
  parseGeminiSuggestions,
} from "../api/gemini.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const words = JSON.parse(fs.readFileSync(path.join(root, "data", "words_bn.json"), "utf-8"));
const bigram = JSON.parse(fs.readFileSync(path.join(root, "data", "bigram_bn.json"), "utf-8"));

async function run(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

await run("Personal model records word + bigram sequence counts with strict privacy sanitization", () => {
  assert.equal(sanitizeWord("পানি।"), "পানি");
  assert.equal(sanitizeWord("আমি পানি"), ""); // rejects multi-word sentences
  assert.equal(sanitizeWord("hello"), ""); // rejects non-Bangla junk
  assert.equal(sanitizeWord("..."), "");

  let m = createEmptyModel();
  let r1 = recordWordSequence(m, "", "আমি");
  assert.equal(r1.changed, true);
  assert.equal(r1.model.words["আমি"], 1);
  assert.deepEqual(r1.model.bigrams, {});

  let r2 = recordWordSequence(r1.model, "আমি", "বালিশ");
  assert.equal(r2.model.words["বালিশ"], 1);
  assert.equal(r2.model.bigrams[`আমি${BIGRAM_SEP}বালিশ`], 1);
  assert.equal(getPersonalBigramCount(r2.model, "আমি", "বালিশ"), 1);

  // "max" merge never double-counts across devices
  const mergedMax = mergeNgramModels(r2.model, r2.model, "max");
  assert.equal(mergedMax.bigrams[`আমি${BIGRAM_SEP}বালিশ`], 1);

  // "add" merge accumulates delta cleanly
  const mergedAdd = mergeNgramModels(r2.model, r2.delta, "add");
  assert.equal(mergedAdd.bigrams[`আমি${BIGRAM_SEP}বালিশ`], 2);

  // Pruning caps huge bigram maps safely
  const huge = { words: {}, bigrams: {} };
  for (let i = 0; i < MAX_PERSONAL_BIGRAMS + 120; i++) {
    huge.bigrams[`ক${BIGRAM_SEP}খ${String.fromCharCode(0x0985 + (i % 30))}${i}`] = i + 1;
  }
  const cleanHuge = sanitizeNgramModel(huge);
  assert.ok(Object.keys(cleanHuge.bigrams).length <= MAX_PERSONAL_BIGRAMS);
});

await run("Calibrated predictor balances personal bigrams vs shared lexicon & cold start", () => {
  const cold = suggestLocal("", "ব্যথা", words, bigram, 5, null);
  assert.equal(cold[0], "করছে"); // shared bigram count 18

  // Single accidental tap (userBg = 1) should NOT crush entrenched shared bigram (18)
  const oneTap = { words: { জল: 1 }, bigrams: { [`ব্যথা${BIGRAM_SEP}জল`]: 1 } };
  const afterOne = suggestLocal("", "ব্যথা", words, bigram, 5, oneTap);
  assert.equal(afterOne[0], "করছে");
  assert.ok(afterOne.includes("জল"), `Expected জল boosted into top 5, got: ${afterOne.join(", ")}`);

  // Confirmed personal bigram (userBg >= 2) decisively wins #1
  const twoTaps = { words: { জল: 2 }, bigrams: { [`ব্যথা${BIGRAM_SEP}জল`]: 2 } };
  const afterTwo = suggestLocal("", "ব্যথা", words, bigram, 5, twoTaps);
  assert.equal(afterTwo[0], "জল");

  // Custom learned word outside words_bn.json is suggested on prefix match
  const custom = { words: { রাফিন: 3 }, bigrams: {} };
  const pref = suggestLocal("রাফ", "", words, bigram, 5, custom);
  assert.equal(pref[0], "রাফিন");
});

await run("mergeSuggestions preserves Top 3 local muscle memory then weaves unique Gemini picks", () => {
  const local = ["পানি", "এখন", "তোমাকে", "চাই", "বাথরুমে"];
  const gemini = ["খাবার", "পানি", "চশমা", "বালিশ", "চাই"];
  const merged = mergeSuggestions(local, gemini, { maxLocalLead: 3, maxTotal: 10 });
  assert.deepEqual(merged.slice(0, 3), ["পানি", "এখন", "তোমাকে"]);
  assert.deepEqual(merged.slice(3, 6), ["খাবার", "চশমা", "বালিশ"]);
  assert.equal(new Set(merged).size, merged.length);
  assert.ok(merged.includes("চাই") && merged.includes("বাথরুমে"));
});

await run("Gemini serverless helper sanitizes input, parses JSON safely, and fails quietly without key", async () => {
  assert.deepEqual(
    sanitizeLastWords(["আমি।", "একটু", "পানি?", "খাবো", "অতিরিক্ত"]),
    ["একটু", "পানি", "খাবো", "অতিরিক্ত"]
  );
  assert.deepEqual(sanitizeLastWords(["আমি\nপানি", "test", ""]), []);

  const parsed = parseGeminiSuggestions('```json\n["খাবো","দিন","পানি","123","খাবো","আসুন"]\n```', ["পানি"]);
  assert.deepEqual(parsed, ["খাবো", "দিন", "আসুন"]);

  // Mock req/res for GET rejection (405)
  const makeRes = () => {
    const res = { statusCode: 0, headers: {}, body: "" };
    res.setHeader = (k, v) => (res.headers[k] = v);
    res.end = (b) => (res.body = b);
    return res;
  };
  const r405 = makeRes();
  await geminiHandler({ method: "GET", headers: {} }, r405);
  assert.equal(r405.statusCode, 405);

  // Mock req/res without GEMINI_API_KEY -> calm 200 not_configured
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const rNoKey = makeRes();
    await geminiHandler(
      { method: "POST", headers: {}, body: { lastWords: ["আমি", "পানি"] } },
      rNoKey
    );
    assert.equal(rNoKey.statusCode, 200);
    const data = JSON.parse(rNoKey.body);
    assert.equal(data.ok, false);
    assert.equal(data.reason, "not_configured");
    assert.deepEqual(data.suggestions, []);
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

await run("Gemini serverless function uses gemini-3.5-flash-lite, thinkingLevel minimal, responseSchema, no temperature", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevModel = process.env.GEMINI_MODEL;
  const prevFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "test-dummy-key-never-real";
  delete process.env.GEMINI_MODEL;

  let capturedUrl = "";
  let capturedBody = null;
  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '["খাবো","দিন","লাগছে","আসুন","চাই"]' }] } }],
      }),
    };
  };

  const makeRes = () => {
    const res = { statusCode: 0, headers: {}, body: "" };
    res.setHeader = (k, v) => (res.headers[k] = v);
    res.end = (b) => (res.body = b);
    return res;
  };

  try {
    const res = makeRes();
    await geminiHandler(
      { method: "POST", headers: { "x-forwarded-for": "10.0.0.99" }, body: { lastWords: ["আমি", "পানি"] } },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.match(capturedUrl, /models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(capturedBody.generationConfig.temperature, undefined);
    assert.equal(capturedBody.generationConfig.maxOutputTokens, 200);
    assert.deepEqual(capturedBody.generationConfig.thinkingConfig, { thinkingLevel: "minimal" });
    assert.deepEqual(capturedBody.generationConfig.responseSchema, {
      type: "ARRAY",
      items: { type: "STRING" },
    });
    const payload = JSON.parse(res.body);
    assert.equal(payload.ok, true);
    assert.equal(payload.model, "gemini-3.5-flash-lite");
    assert.deepEqual(payload.suggestions, ["খাবো", "দিন", "লাগছে", "আসুন", "চাই"]);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
    if (prevModel !== undefined) process.env.GEMINI_MODEL = prevModel;
  }
});

await run("Storage defaults Gemini AI to strict opt-in (false), migrates legacy true once, keeps monotonic bounds", () => {
  assert.equal(DEFAULT_SETTINGS.geminiEnabled, false);
  assert.equal(DEFAULT_SETTINGS.geminiConsentV, GEMINI_CONSENT_VERSION);
  assert.equal(DEFAULT_SETTINGS.patientMinDwell, 800);
  assert.equal(DEFAULT_SETTINGS.patientMaxDwell, 2500);

  // One-time migration: legacy saved geminiEnabled:true (missing geminiConsentV) resets to false
  const migrated = sanitizeSettings({ geminiEnabled: true });
  assert.equal(migrated.geminiEnabled, false);
  assert.equal(migrated.geminiConsentV, GEMINI_CONSENT_VERSION);

  // Full loadSettings()/saveSettings() localStorage migration round-trip
  const prevLs = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  try {
    assert.equal(loadSettings().geminiEnabled, false);
    mem.set(STORAGE_KEY, JSON.stringify({ geminiEnabled: true, appTheme: "dark" }));
    const loadedLegacy = loadSettings();
    assert.equal(loadedLegacy.geminiEnabled, false);
    assert.equal(loadedLegacy.geminiConsentV, GEMINI_CONSENT_VERSION);
    assert.equal(loadedLegacy.appTheme, "dark");
    assert.equal(JSON.parse(mem.get(STORAGE_KEY)).geminiEnabled, false);
    assert.equal(JSON.parse(mem.get(STORAGE_KEY)).geminiConsentV, GEMINI_CONSENT_VERSION);
    saveSettings({ ...loadedLegacy, geminiEnabled: true });
    assert.equal(loadSettings().geminiEnabled, true);
  } finally {
    globalThis.localStorage = prevLs;
  }

  // Subsequent explicit opt-in WITH current geminiConsentV stays true forever
  const optedIn = sanitizeSettings({ geminiEnabled: true, geminiConsentV: GEMINI_CONSENT_VERSION });
  assert.equal(optedIn.geminiEnabled, true);
  assert.equal(optedIn.geminiConsentV, GEMINI_CONSENT_VERSION);
  assert.equal(sanitizeSettings({}).geminiEnabled, false);

  // Monotonic dwell step edge cases (600, 800, 2500, 3000) with bounds [800, 2500]
  assert.equal(computePatientStepDwell(600, "faster", 800, 2500), 600);
  assert.equal(computePatientStepDwell(800, "faster", 800, 2500), 800);
  assert.equal(computePatientStepDwell(1000, "faster", 800, 2500), 800);
  assert.equal(computePatientStepDwell(2500, "faster", 800, 2500), 2300);
  assert.equal(computePatientStepDwell(3000, "faster", 800, 2500), 2800);
  assert.equal(computePatientStepDwell(600, "slower", 800, 2500), 800);
  assert.equal(computePatientStepDwell(800, "slower", 800, 2500), 1000);
  assert.equal(computePatientStepDwell(2500, "slower", 800, 2500), 2500);
  assert.equal(computePatientStepDwell(3000, "slower", 800, 2500), 3000);

  const clamped = sanitizeSettings({ patientMinDwell: 1200, patientMaxDwell: 900 });
  assert.ok(clamped.patientMaxDwell >= clamped.patientMinDwell + 200);

  const rows = buildSettingsRows({
    settings: DEFAULT_SETTINGS,
    adaptiveEnabled: false,
    hasBaseline: false,
    voiceSummary: { hasBanglaVoice: false },
  });
  const flat = rows.flat();
  assert.ok(flat.some((k) => k.cmd === "dwell_faster"));
  assert.ok(flat.some((k) => k.cmd === "dwell_slower"));
  assert.ok(flat.some((k) => k.cmd === "kbd_size_up"));
  assert.ok(flat.some((k) => k.cmd === "kbd_size_down"));
  assert.ok(flat.some((k) => k.cmd === "cycle_app_theme"));
  assert.ok(flat.some((k) => k.cmd === "cycle_hl_theme"));
  assert.ok(flat.some((k) => k.cmd === "test_voice"));
  assert.equal(flat.some((k) => k.cmd === "toggle_write_layout"), false);
  assert.equal(flat.some((k) => k.cmd === "toggle_gemini"), false);
  for (const cmdName of ["kbd_size_down", "kbd_size_up", "dwell_faster", "dwell_slower"]) {
    const btn = flat.find((k) => k.cmd === cmdName);
    assert.ok(btn, `Missing ${cmdName}`);
    assert.equal(/\d/.test(btn.display), false, `Found Latin digit in ${cmdName}: ${btn.display}`);
  }
});

await run("Firebase redirect proxy config (vercel.json), authDomain helper, and sw.js /__/ bypass", () => {
  assert.equal(getEffectiveAuthDomain("sahay-bangla.vercel.app", false), "sahay-239b4.firebaseapp.com");
  assert.equal(getEffectiveAuthDomain("127.0.0.1", true), "sahay-239b4.firebaseapp.com");
  assert.equal(getEffectiveAuthDomain("preview-123.vercel.app", true), "sahay-239b4.firebaseapp.com");
  assert.equal(getEffectiveAuthDomain(PROD_APP_DOMAIN, true), PROD_APP_DOMAIN);

  const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf-8"));
  assert.ok(Array.isArray(vercel.rewrites));
  assert.equal(vercel.rewrites.some((r) => r.source === "/__/auth/:path*" && r.destination === "https://sahay-239b4.firebaseapp.com/__/auth/:path*"), true);
  assert.equal(vercel.rewrites.some((r) => r.source === "/__/firebase/:path*" && r.destination === "https://sahay-239b4.firebaseapp.com/__/firebase/:path*"), true);

  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf-8");
  assert.equal(sw.includes('url.pathname.startsWith("/__/")'), true);

  // Cached auth display profile round-trip (prevents flash & redundant redirect)
  const prevLs = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  try {
    assert.equal(loadCachedAuthProfile(), null);
    saveCachedAuthProfile({ uid: "u123", displayName: "Tamim", email: "t@example.com", accessToken: "SHOULD_NOT_STORE" });
    assert.deepEqual(loadCachedAuthProfile(), { uid: "u123", displayName: "Tamim", email: "t@example.com" });
    clearCachedAuthProfile();
    assert.equal(loadCachedAuthProfile(), null);
  } finally {
    globalThis.localStorage = prevLs;
  }

  // signInWithGoogle must guard existing auth.currentUser before opening popup/redirect
  const fbSrc = fs.readFileSync(path.join(root, "js", "firebase_sync.js"), "utf-8");
  const idxGuard = fbSrc.indexOf("if (auth.currentUser)");
  const idxPopup = fbSrc.indexOf("signInWithPopup(auth, provider)");
  assert.ok(idxGuard > 0 && idxPopup > idxGuard, "Expected auth.currentUser guard before signInWithPopup");
});

console.log("\nAll Phase 7 (Personal Bigram, Sync, Gemini) tests passed!");
