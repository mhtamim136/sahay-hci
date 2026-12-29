import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  addPhraseToCategory,
  updatePhraseInCategory,
  deletePhraseFromCategory,
  sanitizeCategories,
} from "../js/phrases.js";
import {
  buildPhraseBoardRows,
  buildPainLocationRows,
  QUICK_REPLY_ROW,
  buildSettingsRows,
  buildHelpRows,
} from "../js/layout.js";
import {
  DEFAULT_SETTINGS,
  FONT_OPTIONS,
  sanitizeSettings,
  cycleOption,
} from "../js/storage.js";
import { normalizeBangla } from "../js/bangla.js";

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

run("phrases.json loads 4 categories with normalized Bangla phrases", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "data", "phrases.json"), "utf-8"));
  const cats = sanitizeCategories(raw.categories);
  assert.equal(cats.length, 4);
  assert.deepEqual(
    cats.map((c) => c.label),
    ["প্রয়োজন", "স্বাস্থ্য", "পরিবার", "অনুভূতি"]
  );
  for (const c of cats) {
    assert.ok(c.phrases.length >= 6);
    for (const p of c.phrases) {
      assert.equal(p.text, normalizeBangla(p.text));
    }
  }
});

run("Caregiver phrase CRUD helpers add, update, and delete cleanly with Bangla normalization", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "data", "phrases.json"), "utf-8"));
  let cats = sanitizeCategories(raw.categories);

  cats = addPhraseToCategory(cats, "needs", "আমি প\u09A1\u09BCতে চাই");
  const needs = cats.find((c) => c.id === "needs");
  const added = needs.phrases[needs.phrases.length - 1];
  assert.equal(added.text, "আমি পড়তে চাই"); // normalized single-codepoint ড়

  cats = updatePhraseInCategory(cats, "needs", added.id, "আমি বই পড়বো");
  const updated = cats.find((c) => c.id === "needs").phrases.find((p) => p.id === added.id);
  assert.equal(updated.text, "আমি বই পড়বো");

  cats = deletePhraseFromCategory(cats, "needs", added.id);
  assert.equal(
    cats.find((c) => c.id === "needs").phrases.some((p) => p.id === added.id),
    false
  );
});

run("buildPhraseBoardRows shows Quick Replies on Row 0, categories on Row 1, 2-col phrases, and universal ডাকুন", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(root, "data", "phrases.json"), "utf-8"));
  const cats = sanitizeCategories(raw.categories);
  const rows = buildPhraseBoardRows(cats, "health");

  // Row 0 = Quick Reply Row (হ্যাঁ | না | পানি | ব্যথা | ডাকুন)
  assert.deepEqual(
    rows[0].map((k) => k.display),
    QUICK_REPLY_ROW.map((k) => k.display)
  );
  assert.deepEqual(
    rows[0].map((k) => k.display),
    ["হ্যাঁ", "না", "পানি", "ব্যথা", "ডাকুন"]
  );
  assert.equal(rows[0][rows[0].length - 1].cmd, "quick_call");

  // Row 1 = categories
  assert.equal(rows[1].length, 4);
  assert.equal(rows[1][1].role, "selected_cat");
  assert.equal(rows[1][1].display, "স্বাস্থ্য");
  // 6 health phrases -> 3 rows of 2
  assert.equal(rows[2].length, 2);
  assert.equal(rows[2][0].display, "ডাক্তার ডাকুন");
  assert.equal(rows[4].length, 2);
  // Last row = Write, Menu, Pause, Quick Call
  const nav = rows[rows.length - 1];
  assert.deepEqual(
    nav.map((k) => k.cmd),
    ["navigate", "menu", "pause", "quick_call"]
  );

  // Feature 3 Body Map pain picker (sahay-pain-fix): 6 rows with breathing distress + ডাকুন in Row 0
  const painRows = buildPainLocationRows();
  assert.equal(painRows.length, 6);
  assert.deepEqual(painRows[0].map((k) => k.cmd), ["chest_breathing_alert", "quick_call"]);
  assert.deepEqual(painRows[1].map((k) => k.display), ["মাথা", "গলা"]);
  assert.deepEqual(painRows[2].map((k) => k.display), ["বুক", "পেট", "পিঠ", "কোমর"]);
  assert.deepEqual(painRows[3].map((k) => k.display), ["ডান হাত", "বাম হাত"]);
  assert.deepEqual(painRows[4].map((k) => k.display), ["ডান পা", "বাম পা"]);
  assert.deepEqual(painRows[5].map((k) => k.cmd), ["close_overlay"]);
});

run("Settings validation preserves independent keyboard & text fonts/sizes and excludes caregiver trap", () => {
  const custom = sanitizeSettings({
    kbdFont: "Hind Siliguri",
    kbdFontSize: 34,
    editorFont: "Noto Serif Bengali",
    editorFontSize: 38,
    highlightTheme: "cyan",
    highlightSize: "extra",
    sessionLabel: "foot",
    dwellMs: 1200,
  });

  assert.equal(custom.kbdFont, "Hind Siliguri");
  assert.equal(custom.kbdFontSize, 34);
  assert.equal(custom.editorFont, "Noto Serif Bengali");
  assert.equal(custom.editorFontSize, 38);
  assert.equal(custom.highlightTheme, "cyan");
  assert.equal(custom.highlightSize, "extra");
  assert.equal(custom.sessionLabel, "foot");

  const fontIds = FONT_OPTIONS.map((f) => f.id);
  assert.equal(cycleOption("Noto Sans Bengali", fontIds), "Hind Siliguri");
  assert.equal(cycleOption("Noto Serif Bengali", fontIds), "Noto Sans Bengali");

  const sRows = buildSettingsRows({
    settings: custom,
    adaptiveEnabled: false,
    hasBaseline: false,
    voiceSummary: { hasBanglaVoice: false },
  });
  const allCmds = sRows.flat().map((c) => c.cmd);
  assert.equal(allCmds.includes("caregiver_mode"), false); // Never expose lockout toggle in scan grid
  assert.deepEqual(
    sRows[sRows.length - 1].map((c) => c.cmd),
    ["navigate", "menu", "pause", "quick_call"]
  );
  assert.deepEqual(
    sRows[2].map((c) => c.cmd),
    ["toggle_sound_feedback", "toggle_auto_speak", "test_voice"]
  );
  assert.equal(sRows[2][0].isToggle, true);
  assert.equal(sRows[2][1].isToggle, true);
  assert.deepEqual(
    sRows[3].map((c) => c.cmd),
    ["cycle_app_theme", "cycle_hl_theme"]
  );
  assert.ok(sRows[3][1].colorDot);
  assert.deepEqual(
    buildHelpRows()[0].map((c) => c.cmd),
    ["navigate", "menu", "pause", "quick_call"]
  );

  // Limit states reflect patientMinDwell/patientMaxDwell and font bounds (18..44)
  const atMin = buildSettingsRows({
    settings: sanitizeSettings({ dwellMs: 800, patientMinDwell: 800, kbdFontSize: 18 }),
  });
  assert.equal(atMin[0][1].isLimit, true);
  assert.equal(atMin[1][0].isLimit, true);
  const atMax = buildSettingsRows({
    settings: sanitizeSettings({ dwellMs: 2500, patientMaxDwell: 2500, kbdFontSize: 44 }),
  });
  assert.equal(atMax[0][0].isLimit, true);
  assert.equal(atMax[1][1].isLimit, true);
});

console.log("\nAll Phase 4 tests passed!");
