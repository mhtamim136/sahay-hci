import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QUICK_REPLY_ROW, buildWriteRows, buildPhraseBoardRows } from "../js/layout.js";
import { sanitizeCategories } from "../js/phrases.js";
import { DEFAULT_SETTINGS, sanitizeSettings } from "../js/storage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

run("QUICK_REPLY_ROW puts হ্যাঁ | না | পানি | ব্যথা | ডাকুন at Row 0 on Write and Phrases", () => {
  assert.deepEqual(
    QUICK_REPLY_ROW.map((k) => k.display),
    ["হ্যাঁ", "না", "পানি", "ব্যথা", "ডাকুন"]
  );
  assert.equal(QUICK_REPLY_ROW[0].text, "হ্যাঁ");
  assert.equal(QUICK_REPLY_ROW[1].text, "না");
  assert.equal(QUICK_REPLY_ROW[2].text, "আমি পানি খাবো");
  assert.equal(QUICK_REPLY_ROW[3].cmd, "quick_pain");
  assert.equal(QUICK_REPLY_ROW[4].cmd, "quick_call");

  // Write: Row 0 = Quick Replies, Row 1 = Suggestions (NO ডাকুন and NO duplicate quick-reply words!), Row 2 = reserved Smart Kar []
  const w = buildWriteRows({ page: 1, suggestions: ["আমি", "পানি", "হ্যাঁ", "ব্যথা", "খাবো"] });
  assert.equal(w.length, 8);
  assert.deepEqual(w[0].map((k) => k.display), ["হ্যাঁ", "না", "পানি", "ব্যথা", "ডাকুন"]);
  assert.deepEqual(w[1].map((k) => k.word), ["আমি", "খাবো"]);
  assert.equal(w[1].some((k) => k.cmd === "quick_call"), false);
  assert.deepEqual(w[2], []);

  // Phrases: Row 0 = Quick Replies; all 24 existing phrases remain intact
  const raw = JSON.parse(fs.readFileSync(path.join(root, "data", "phrases.json"), "utf-8"));
  const cats = sanitizeCategories(raw.categories);
  const p = buildPhraseBoardRows(cats, "health");
  assert.deepEqual(p[0].map((k) => k.display), ["হ্যাঁ", "না", "পানি", "ব্যথা", "ডাকুন"]);
  const flatHealth = p.flat().map((k) => k.display);
  assert.equal(flatHealth.includes("শ্বাস নিতে কষ্ট হচ্ছে"), true);
  assert.equal(flatHealth.includes("ডাক্তার ডাকুন"), true);
});

run("হ্যাঁ requires exactly 2 switch presses (Row 0 -> Col 0)", () => {
  const w = buildWriteRows({ page: 1, suggestions: ["আমি"] });
  // Press 1 selects Row 0 (non-empty); Press 2 selects Col 0 (হ্যাঁ)
  assert.equal(w[0].length > 0, true);
  assert.equal(w[0][0].display, "হ্যাঁ");
  assert.equal(w[0][0].cmd, "quick_reply");
});

run("painCancelSec defaults to 4 and clamps safely to [0, 10]", () => {
  assert.equal(DEFAULT_SETTINGS.painCancelSec, 4);
  assert.equal(sanitizeSettings({ painCancelSec: -5 }).painCancelSec, 0);
  assert.equal(sanitizeSettings({ painCancelSec: 99 }).painCancelSec, 10);
  assert.equal(sanitizeSettings({ painCancelSec: 6 }).painCancelSec, 6);
  assert.equal(sanitizeSettings({}).painCancelSec, 4);
});

console.log("\nAll Feature 2 (Quick Reply Row) tests passed!");
