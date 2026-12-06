import assert from "node:assert/strict";
import { Editor } from "../js/editor.js";
import { buildWriteRows, buildSettingsRows, buildPracticeRows, PAGE_1_ALPHA_ROWS } from "../js/layout.js";
import { DEFAULT_SETTINGS, APP_THEMES, sanitizeSettings } from "../js/storage.js";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

run("Editor.getSignPreviewState returns dynamic consonant clusters and valid mark states", () => {
  const ed = new Editor();
  assert.deepEqual(ed.getSignPreviewState(), {
    signBase: null,
    canAttachSign: false,
    canAttachMark: false,
  });

  ed.insertChar("ম", "consonant");
  assert.deepEqual(ed.getSignPreviewState(), {
    signBase: "ম",
    canAttachSign: true,
    canAttachMark: true,
  });

  ed.insertChar("\u09CD", "hasanta"); // ম্
  assert.deepEqual(ed.getSignPreviewState(), {
    signBase: null,
    canAttachSign: false,
    canAttachMark: false,
  });

  ed.insertChar("য", "consonant"); // ম্য
  assert.deepEqual(ed.getSignPreviewState(), {
    signBase: "ম্য",
    canAttachSign: true,
    canAttachMark: true,
  });

  ed.insertChar("\u09BE", "sign"); // ম্যা
  assert.deepEqual(ed.getSignPreviewState(), {
    signBase: "ম্যা",
    canAttachSign: false,
    canAttachMark: true,
  });

  ed.insertSpace();
  assert.deepEqual(ed.getSignPreviewState(), {
    signBase: null,
    canAttachSign: false,
    canAttachMark: false,
  });

  ed.insertChar("আ", "vowel");
  assert.deepEqual(ed.getSignPreviewState(), {
    signBase: "আ",
    canAttachSign: false,
    canAttachMark: true,
  });
});

run("Storage supports 4 themes, writeLayout, and soundFeedback defaults safely", () => {
  assert.equal(DEFAULT_SETTINGS.appTheme, "dark");
  assert.equal(DEFAULT_SETTINGS.writeLayout, "frequency");
  assert.equal(DEFAULT_SETTINGS.soundFeedback, false);
  assert.deepEqual(Object.keys(APP_THEMES), ["dark", "day", "cream", "contrast"]);

  const s = sanitizeSettings({
    appTheme: "day",
    writeLayout: "alphabetical",
    soundFeedback: true,
  });
  assert.equal(s.appTheme, "day");
  assert.equal(s.writeLayout, "alphabetical");
  assert.equal(s.soundFeedback, true);

  const fallback = sanitizeSettings({ appTheme: "unknown", writeLayout: "weird" });
  assert.equal(fallback.appTheme, "dark");
  assert.equal(fallback.writeLayout, "frequency");
});

run("Write supports alphabetical layout and Practice includes single-switch Reset", () => {
  const alphaWrite = buildWriteRows({ page: 1, suggestions: [], writeLayout: "alphabetical" });
  assert.equal(alphaWrite[1][0].output, PAGE_1_ALPHA_ROWS[0][0].output); // অ
  assert.equal(alphaWrite[2][2].output, "ক");

  const sRows = buildSettingsRows({
    settings: DEFAULT_SETTINGS,
    adaptiveEnabled: false,
    hasBaseline: false,
    voiceSummary: { hasBanglaVoice: false },
  });
  const cmds = sRows.flat().map((c) => c.cmd);
  assert.ok(cmds.includes("cycle_app_theme"));
  assert.ok(cmds.includes("toggle_write_layout"));
  assert.ok(cmds.includes("toggle_sound_feedback"));
  assert.equal(cmds.includes("caregiver_mode"), false);

  const pRows = buildPracticeRows({ page: 1, suggestions: [], layoutMode: "frequency_prediction" });
  assert.ok(pRows[pRows.length - 1].some((c) => c.cmd === "practice_reset"));
});

console.log("\nAll Step A-C enhancement tests passed!");
