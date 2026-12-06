import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COVERAGE_20_SENTENCES,
  verifySentenceCoverage,
  predictKlmSentence,
  computeTrialMetrics,
  graphemeEditDistance,
} from "../js/evaluation.js";
import {
  PAGE_1_ROWS,
  PAGE_2_ROWS,
  PAGE_1_ALPHA_ROWS,
  PAGE_2_ALPHA_ROWS,
  buildPracticeRows,
} from "../js/layout.js";
import { Editor } from "../js/editor.js";
import { Logger } from "../js/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const words = JSON.parse(fs.readFileSync(path.join(root, "data", "words_bn.json"), "utf-8"));
const bigram = JSON.parse(fs.readFileSync(path.join(root, "data", "bigram_bn.json"), "utf-8"));

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

run("Plain alphabetical layout has exact 67-character parity with frozen frequency inventory", () => {
  const collect = (r1, r2) =>
    new Set([...r1.slice(0, 4).flat(), ...r2.slice(0, 4).flat(), ...r2[4].slice(0, 3)].map((k) => k.output));
  const freqSet = collect(PAGE_1_ROWS, PAGE_2_ROWS);
  const alphaSet = collect(PAGE_1_ALPHA_ROWS, PAGE_2_ALPHA_ROWS);
  assert.equal(freqSet.size, 67);
  assert.equal(alphaSet.size, 67);
  assert.deepEqual([...freqSet].sort(), [...alphaSet].sort());
});

run("20-sentence Bangla coverage test passes 100% with ~90% Page 1 coverage", () => {
  assert.equal(COVERAGE_20_SENTENCES.length, 20);
  const cov = verifySentenceCoverage(COVERAGE_20_SENTENCES, Editor);
  assert.equal(cov.allSupported, true, `Missing: ${JSON.stringify(cov.missingChars)} Failures: ${JSON.stringify(cov.validationFailures)}`);
  assert.equal(cov.missingChars.length, 0);
  assert.equal(cov.validationFailures.length, 0);
  assert.ok(cov.page1SharePct >= 85, `Expected >= 85% Page 1 coverage, got ${cov.page1SharePct}%`);
});

run("KLM model predicts C (frequency + prediction) < B (frequency) < A (plain alphabetical)", () => {
  const sentence = "আমি পানি খাবো।";
  const a = predictKlmSentence({ sentence, layoutMode: "plain_alpha", words, bigram, dwellMs: 1000 });
  const b = predictKlmSentence({ sentence, layoutMode: "frequency_only", words, bigram, dwellMs: 1000 });
  const c = predictKlmSentence({ sentence, layoutMode: "frequency_prediction", words, bigram, dwellMs: 1000 });

  assert.ok(c.estimatedMs < b.estimatedMs, `Expected C (${c.estimatedMs}) < B (${b.estimatedMs})`);
  assert.ok(b.estimatedMs < a.estimatedMs, `Expected B (${b.estimatedMs}) < A (${a.estimatedMs})`);
  assert.ok(c.estimatedPresses < b.estimatedPresses);
  assert.ok(b.estimatedPresses < a.estimatedPresses);
});

run("Trial metrics compute separate text-selection savings and switch-activation savings", () => {
  const m = computeTrialMetrics({
    target: "আমি পানি খাবো।",
    typed: "আমি পানি খাবো।",
    elapsedMs: 22000,
    selectedItems: 4,
    physicalPresses: 8,
    correctedErrors: 0,
    plainBaselinePresses: 44,
  });

  assert.equal(m.uncorrectedErrors, 0);
  assert.ok(m.cpm > 0);
  assert.ok(m.textSelectionSavingsPct > 0);
  assert.ok(m.switchActivationSavingsPct > 0);
  assert.notEqual(m.textSelectionSavingsPct, m.switchActivationSavingsPct);

  const emptyMetrics = computeTrialMetrics({
    target: "আমি পানি খাবো।",
    typed: "",
    elapsedMs: 0,
    selectedItems: 0,
    physicalPresses: 0,
    correctedErrors: 0,
    plainBaselinePresses: 44,
  });
  assert.equal(emptyMetrics.textSelectionSavingsPct, 0);
  assert.equal(emptyMetrics.switchActivationSavingsPct, 0);

  assert.equal(graphemeEditDistance("আমি পানি খাবো।", "আমি পানি খাবে।"), 1);
});

run("Editor auto-trims suggestion trailing space before sentence punctuation (। / ?) and supports undo", () => {
  const ed = new Editor();
  ed.acceptSuggestion("খাবো", 1);
  assert.equal(ed.getPlainText(), "খাবো ");
  ed.insertChar("।", "punct", 2);
  assert.equal(ed.getPlainText(), "খাবো।");
  ed.undo();
  assert.equal(ed.getPlainText(), "খাবো ");
});

run("Practice layout builder switches A/B/C and Logger records trial_completed in CSV", () => {
  const pA = buildPracticeRows({ page: 1, suggestions: ["আমি"], layoutMode: "plain_alpha" });
  const pC = buildPracticeRows({ page: 1, suggestions: ["আমি"], layoutMode: "frequency_prediction" });
  assert.equal(pA[0].length, 0);
  assert.equal(pC[0].length, 1);

  const log = new Logger({ sessionLabel: "hand", layoutMode: "frequency_prediction", targetSentence: "আমি পানি খাবো।" });
  log.log("trial_completed", { dwellMs: 1000, elapsedMs: 20500, note: "cpm=29.3" });
  const csv = log.toCSV();
  assert.match(csv, /trial_completed/);
  assert.match(csv, /আমি পানি খাবো।/);
});

console.log("\nAll Phase 5 tests passed!");
