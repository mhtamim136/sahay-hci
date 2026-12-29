import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getTimeBucket,
  createEmptyUsageData,
  recordUsageWord,
  recordUsagePhrase,
  applyWeeklyDecayIfDue,
  getTimeAwareTopWords,
  getTimeAwareTopPhrases,
  WEEK_MS,
} from "../js/usage.js";
import { suggestLocal } from "../js/predictor.js";
import { buildPhraseBoardRows } from "../js/layout.js";
import { sanitizeCategories } from "../js/phrases.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const words = JSON.parse(fs.readFileSync(path.join(root, "data", "words_bn.json"), "utf-8"));
const bigram = JSON.parse(fs.readFileSync(path.join(root, "data", "bigram_bn.json"), "utf-8"));
const phrasesRaw = JSON.parse(fs.readFileSync(path.join(root, "data", "phrases.json"), "utf-8"));
const cats = sanitizeCategories(phrasesRaw.categories);

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

run("getTimeBucket maps morning 5-11, noon 11-16, evening 16-20, night 20-5", () => {
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 5, 0)), "morning");
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 10, 59)), "morning");
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 11, 0)), "noon");
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 15, 59)), "noon");
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 16, 0)), "evening");
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 19, 59)), "evening");
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 20, 0)), "night");
  assert.equal(getTimeBucket(new Date(2026, 11, 29, 4, 59)), "night");
});

run("Morning vs night return different lists; <3 uses keeps default unchanged", () => {
  const morning = new Date(2026, 11, 29, 8, 0);
  const night = new Date(2026, 11, 29, 22, 0);

  let u = createEmptyUsageData(morning.getTime());
  // Only 2 uses (< 3 threshold) -> ZERO reordering!
  u = recordUsageWord(u, "খাবো", morning);
  u = recordUsageWord(u, "খাবো", morning);
  assert.deepEqual(getTimeAwareTopWords(u, { date: morning }), []);
  assert.deepEqual(
    suggestLocal("", "", words, bigram, 5, null, u, morning),
    suggestLocal("", "", words, bigram, 5)
  );

  // Add 1 more morning use of খাবো (total 3) & 3 night uses of ঘুম (or বিশ্রাম)
  u = recordUsageWord(u, "খাবো", morning);
  u = recordUsageWord(u, "পানি", night);
  u = recordUsageWord(u, "পানি", night);
  u = recordUsageWord(u, "পানি", night);

  assert.equal(getTimeAwareTopWords(u, { date: morning })[0], "খাবো");
  assert.equal(getTimeAwareTopWords(u, { date: night })[0], "পানি");

  // Sentence-start uses time-aware ranking
  assert.equal(suggestLocal("", "", words, bigram, 5, null, u, morning)[0], "খাবো");
  assert.equal(suggestLocal("", "", words, bigram, 5, null, u, night)[0], "পানি");

  // Mid-word typing keeps original prediction rule (ignores timeUsage)
  assert.deepEqual(
    suggestLocal("খা", "", words, bigram, 5, null, u, night),
    suggestLocal("খা", "", words, bigram, 5)
  );

  // Phrases: "এখন বেশি বলেন" row inserted ONLY when >=3 uses; all categories stay fixed!
  assert.deepEqual(getTimeAwareTopPhrases(u, cats, { date: morning }), []);
  u = recordUsagePhrase(u, "n1", morning);
  u = recordUsagePhrase(u, "n1", morning);
  u = recordUsagePhrase(u, "n1", morning);
  u = recordUsagePhrase(u, "n5", night);
  u = recordUsagePhrase(u, "n5", night);
  u = recordUsagePhrase(u, "n5", night);

  const morningTop = getTimeAwareTopPhrases(u, cats, { date: morning });
  const nightTop = getTimeAwareTopPhrases(u, cats, { date: night });
  assert.equal(morningTop[0].id, "n1");
  assert.equal(nightTop[0].id, "n5");

  const board = buildPhraseBoardRows(cats, "needs", morningTop);
  assert.deepEqual(board[0].map((k) => k.display), ["হ্যাঁ", "না", "পানি", "ব্যথা", "ডাকুন"]);
  assert.equal(board[1][0].role, "time_top");
  assert.equal(board[2][0].role, "selected_cat"); // categories intact!
});

run("Weekly decay multiplies counts by 0.8 per elapsed week", () => {
  const t0 = new Date(2026, 11, 1, 9, 0).getTime();
  let u = createEmptyUsageData(t0);
  for (let i = 0; i < 10; i++) u = recordUsageWord(u, "পানি", new Date(t0));
  const after1w = applyWeeklyDecayIfDue(u, t0 + WEEK_MS + 1000);
  assert.equal(after1w.buckets.morning.words["পানি"], 8);
  const after2w = applyWeeklyDecayIfDue(u, t0 + 2 * WEEK_MS + 1000);
  assert.equal(after2w.buckets.morning.words["পানি"], 6.4);
});

console.log("\nAll Feature 4 (Time-of-Day Usage) tests passed!");
