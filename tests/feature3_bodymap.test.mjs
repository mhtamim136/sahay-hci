import assert from "node:assert/strict";
import {
  buildCleanBodyMapSvgMarkup,
  formatPainSentence,
  appendPainLogEntry,
  sanitizePainLog,
  MAX_PAIN_LOG_ENTRIES,
} from "../js/bodymap.js";
import { buildPainLocationRows, buildPainLevelRows } from "../js/layout.js";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

run("Pain body map puts patient RIGHT on screen LEFT and covers all 5 exact rows", () => {
  const svg = buildCleanBodyMapSvgMarkup();
  assert.equal(svg.includes("আপনার ডান"), true);
  assert.equal(svg.includes("আপনার বাম"), true);
  // Extract right_arm and left_arm x coords: right_arm must be smaller (left side of screen)
  const rightX = Number(svg.match(/data-part="right_arm"[^>]*\sx="(\d+)"/)[1]);
  const leftX = Number(svg.match(/data-part="left_arm"[^>]*\sx="(\d+)"/)[1]);
  assert.ok(rightX < leftX, `Expected right_arm x(${rightX}) < left_arm x(${leftX})`);

  const rows = buildPainLocationRows();
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0].map((k) => k.display), ["মাথা", "গলা"]);
  assert.deepEqual(rows[1].map((k) => k.display), ["বুক", "পেট", "পিঠ", "কোমর"]);
  assert.deepEqual(rows[2].map((k) => k.display), ["ডান হাত", "বাম হাত"]);
  assert.deepEqual(rows[3].map((k) => k.display), ["ডান পা", "বাম পা"]);
  assert.deepEqual(rows[4].map((k) => k.display), ["ফিরুন", "ডাকুন"]);
});

run("Pain level picker exposes faces, adds শ্বাস নিতে কষ্ট for chest, and formats exact sentences", () => {
  const stomach = buildPainLevelRows("stomach");
  assert.deepEqual(stomach[0].map((k) => k.display), ["অল্প", "মাঝারি", "খুব বেশি"]);
  assert.equal(stomach[0].every((k) => Boolean(k.face)), true);
  assert.equal(stomach.flat().some((k) => k.cmd === "chest_breathing_alert"), false);

  const chest = buildPainLevelRows("chest");
  assert.equal(chest.flat().some((k) => k.cmd === "chest_breathing_alert"), true);
  assert.equal(chest.flat().find((k) => k.cmd === "chest_breathing_alert").display, "শ্বাস নিতে কষ্ট");

  assert.equal(formatPainSentence("stomach", "severe"), "আমার পেটে খুব বেশি ব্যথা করছে");
  assert.equal(formatPainSentence("right_arm", "mild"), "আমার ডান হাতে অল্প ব্যথা করছে");
});

run("Pain log caps cleanly at 200 entries and stores only part/level/ts", () => {
  let log = [];
  for (let i = 0; i < 205; i++) {
    log = appendPainLogEntry(log, { part: "head", level: "mild", ts: 1000 + i });
  }
  assert.equal(log.length, MAX_PAIN_LOG_ENTRIES);
  assert.equal(log[0].ts, 1005);
  const bad = sanitizePainLog([{ part: "invalid", ts: 500 }, { part: "head", level: "severe", ts: 900, text: "secret" }]);
  assert.equal(bad.length, 1);
  assert.equal("text" in bad[0], false);
});

console.log("\nAll Feature 3 (SVG Body Map) tests passed!");
