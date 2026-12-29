import assert from "node:assert/strict";
import {
  buildCleanBodyMapSvgMarkup,
  formatPainSentence,
  appendPainLogEntry,
  sanitizePainLog,
  MAX_PAIN_LOG_ENTRIES,
} from "../js/bodymap.js";
import {
  buildPainLocationRows,
  buildPainLevelRows,
  buildPainCancelRows,
} from "../js/layout.js";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

run("Pain body map shows connected Front+Back silhouettes with patient RIGHT on screen LEFT and 6 rows (breathing in Row 0)", () => {
  const svg = buildCleanBodyMapSvgMarkup();
  assert.equal(svg.includes("সামনে"), true);
  assert.equal(svg.includes("পেছন"), true);
  assert.equal(svg.includes("আপনার ডান"), true);
  assert.equal(svg.includes("আপনার বাম"), true);
  assert.equal(svg.includes("bm-chip-label"), false);

  const [frontMarkup, backMarkup] = svg.split("পেছন");
  const frontRightX = Number(frontMarkup.match(/data-part="right_arm"\s+d="M(\d+)/)[1]);
  const frontLeftX = Number(frontMarkup.match(/data-part="left_arm"\s+d="M(\d+)/)[1]);
  assert.ok(frontRightX < frontLeftX, `Expected front right_arm M${frontRightX} < left_arm M${frontLeftX}`);
  assert.equal(frontMarkup.includes('data-part="chest"'), true);
  assert.equal(frontMarkup.includes('data-part="stomach"'), true);
  assert.equal(backMarkup.includes('data-part="back"'), true);
  assert.equal(backMarkup.includes('data-part="waist"'), true);

  const rows = buildPainLocationRows();
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[0].map((k) => k.display), ["শ্বাস নিতে কষ্ট", "ডাকুন"]);
  assert.equal(rows[0][0].cmd, "chest_breathing_alert");
  assert.equal(rows[0][1].cmd, "quick_call");
  assert.deepEqual(rows[1].map((k) => k.display), ["মাথা", "গলা"]);
  assert.deepEqual(rows[2].map((k) => k.display), ["বুক", "পেট", "পিঠ", "কোমর"]);
  assert.deepEqual(rows[3].map((k) => k.display), ["ডান হাত", "বাম হাত"]);
  assert.deepEqual(rows[4].map((k) => k.display), ["ডান পা", "বাম পা"]);
  assert.deepEqual(rows[5].map((k) => k.display), ["ফিরুন"]);
});

run("Pain level picker exposes faces + 1-2-3 bars, cancel row, and formats exact sentences", () => {
  const stomach = buildPainLevelRows("stomach");
  assert.equal(stomach.length, 2);
  assert.deepEqual(stomach[0].map((k) => k.display), ["অল্প", "মাঝারি", "খুব বেশি"]);
  assert.deepEqual(stomach[0].map((k) => k.bars), [1, 2, 3]);
  assert.equal(stomach[0].every((k) => Boolean(k.face)), true);
  assert.deepEqual(stomach[1].map((k) => k.cmd), ["pain_back_to_part", "quick_call"]);

  const chest = buildPainLevelRows("chest");
  assert.equal(chest.length, 2);
  assert.equal(chest.flat().some((k) => k.cmd === "chest_breathing_alert"), false);

  const cancelRows = buildPainCancelRows();
  assert.equal(cancelRows.length, 1);
  assert.equal(cancelRows[0][0].cmd, "cancel_pain_send");
  assert.equal(cancelRows[0][0].display, "ভুল হয়েছে, বাতিল করতে সুইচ চাপুন");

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
