import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Editor } from "../js/editor.js";
import {
  buildWriteRows,
  buildSettingsRows,
  buildPracticeRows,
  PAGE_1_ALPHA_ROWS,
  buildSmartKarRow,
} from "../js/layout.js";
import { DEFAULT_SETTINGS, APP_THEMES, sanitizeSettings } from "../js/storage.js";
import { predictKlmSentence, predictSmartWriteKlmSentence } from "../js/evaluation.js";
import { formatShortVoiceLabel, BanglaTTS } from "../js/tts.js";
import { suggestLocal } from "../js/predictor.js";
import { toBnDigits } from "../js/bangla.js";
import { buildWriteRecoveryRow } from "../js/layout.js";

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

run("Storage supports 4 themes (day default), writeLayout, autoSpeakWord, and soundFeedback defaults safely", () => {
  assert.equal(DEFAULT_SETTINGS.appTheme, "day");
  assert.equal(DEFAULT_SETTINGS.writeLayout, "frequency");
  assert.equal(DEFAULT_SETTINGS.boardMode, "full");
  assert.equal(DEFAULT_SETTINGS.soundFeedback, false);
  assert.equal(DEFAULT_SETTINGS.autoSpeakWord, false);
  assert.deepEqual(Object.keys(APP_THEMES), ["dark", "day", "cream", "contrast"]);

  const s = sanitizeSettings({
    appTheme: "dark",
    writeLayout: "alphabetical",
    boardMode: "simple",
    soundFeedback: true,
    autoSpeakWord: true,
  });
  assert.equal(s.appTheme, "dark");
  assert.equal(s.writeLayout, "alphabetical");
  assert.equal(s.boardMode, "simple");
  assert.equal(s.soundFeedback, true);
  assert.equal(s.autoSpeakWord, true);

  const fallback = sanitizeSettings({ appTheme: "unknown", writeLayout: "weird", boardMode: "x" });
  assert.equal(fallback.appTheme, "day");
  assert.equal(fallback.writeLayout, "frequency");
  assert.equal(fallback.boardMode, "full");
});

run("Write & Practice align on reserved Smart Kar Row, Page 2 is on unified action row, and Settings stay patient-safe", () => {
  const alphaWrite = buildWriteRows({ page: 1, suggestions: [], writeLayout: "alphabetical" });
  // Row 0 = Quick Replies, Row 1 = suggestions, Row 2 = reserved Smart Kar [], Row 3 = (অ), Row 4 = (ও, ঔ, ক...)
  assert.equal(alphaWrite[0][0].display, "হ্যাঁ");
  assert.deepEqual(alphaWrite[2], []);
  assert.equal(alphaWrite[3][0].output, PAGE_1_ALPHA_ROWS[0][0].output); // অ
  assert.equal(alphaWrite[4][2].output, "ক");

  // Unified 10-item action row places আরও বর্ণ (page2) at Col 6 and আরও কাজ (more_actions) at Col 9
  const freqWrite = buildWriteRows({ page: 1, suggestions: [] });
  assert.equal(freqWrite[7].length, 10);
  assert.equal(freqWrite[7][6].cmd, "page2");
  assert.equal(freqWrite[7][9].cmd, "more_actions");

  const sRows = buildSettingsRows({
    settings: DEFAULT_SETTINGS,
    adaptiveEnabled: false,
    hasBaseline: false,
    voiceSummary: { hasBanglaVoice: false },
  });
  const cmds = sRows.flat().map((c) => c.cmd);
  assert.ok(cmds.includes("dwell_faster"));
  assert.ok(cmds.includes("dwell_slower"));
  assert.ok(cmds.includes("kbd_size_up"));
  assert.ok(cmds.includes("toggle_sound_feedback"));
  assert.ok(cmds.includes("toggle_auto_speak"));
  assert.ok(cmds.includes("quick_call"));
  assert.equal(cmds.includes("caregiver_mode"), false);
  assert.equal(cmds.includes("cycle_app_theme"), true);
  assert.equal(cmds.includes("cycle_hl_theme"), true);
  assert.equal(cmds.includes("test_voice"), true);
  assert.equal(cmds.includes("toggle_write_layout"), false);
  assert.equal(cmds.includes("toggle_gemini"), false);

  const ed = new Editor();
  ed.insertChar("ক", "consonant");
  const pRowsWithKar = buildPracticeRows({
    page: 1,
    suggestions: ["করছে"],
    layoutMode: "frequency_prediction",
    signPreview: ed.getSignPreviewState(),
  });
  assert.equal(pRowsWithKar[1].some((k) => k.display === "কা"), true);
  assert.equal(pRowsWithKar[2][0].output, "ক");
  const pBottom = pRowsWithKar[pRowsWithKar.length - 1];
  const resetKey = pBottom.find((c) => c.cmd === "practice_reset");
  assert.ok(resetKey);
  assert.notEqual(resetKey.role, "danger"); // Non-red calm styling per Step 5
  assert.equal(pBottom[pBottom.length - 1].cmd, "quick_call");
  assert.equal(pRowsWithKar.flat().some((k) => (k.display || "").includes("\u25CC")), false);
});

run("2-page Smart Kar Row reserves Row 2 (zero jump), eliminates dotted circles (U+25CC), and exposes all signs/folas", () => {
  const ed = new Editor();
  // Empty editor -> 0 dotted circles, Row 2 reserved as [] (zero jump!), 8 total rows
  const emptyRows = buildWriteRows({ page: 1, suggestions: [], signPreview: ed.getSignPreviewState() });
  assert.equal(emptyRows.length, 8);
  assert.deepEqual(emptyRows[2], []);
  assert.equal(emptyRows.flat().some((k) => (k.display || "").includes("\u25CC")), false);
  assert.equal(emptyRows.flat().some((k) => k.isSmartKar), false);

  // Type ব -> Smart Kar Row fills Row 2 in-place (still 8 total rows — zero vertical jump!)
  ed.insertChar("ব", "consonant");
  const afterB = buildWriteRows({ page: 1, suggestions: ["ব্যথা"], signPreview: ed.getSignPreviewState() });
  assert.equal(afterB.length, 8);
  assert.deepEqual(
    afterB[2].map((k) => k.display),
    ["বা", "বি", "বী", "বু", "বে", "বো", "ব্য", "ব্র", "ব্", "আরও কার"]
  );
  assert.equal(afterB[2][6].hint, "য-ফলা");
  assert.equal(afterB[2][7].hint, "র-ফলা");
  assert.equal(afterB[2][8].hint, "যুক্ত");
  assert.equal(afterB[2][9].cmd, "kar_more");

  // Smart Kar Page 2 exposes ব-ফলা, ূ, ৃ, ৈ, ৌ, ং, ঃ, ঁ cleanly with ← আগে back button
  const afterBP2 = buildWriteRows({
    page: 1,
    karPage: 1,
    suggestions: ["ব্যথা"],
    signPreview: ed.getSignPreviewState(),
  });
  assert.deepEqual(
    afterBP2[2].map((k) => k.display),
    ["← আগে", "ব্ব", "বূ", "বৃ", "বৈ", "বৌ", "বং", "বঃ", "বঁ"]
  );
  assert.equal(afterBP2[2][1].hint, "ব-ফলা");
  assert.equal(afterBP2.flat().some((k) => (k.display || "").includes("\u25CC")), false);
  assert.deepEqual(buildSmartKarRow(null, 0), []);

  // Pick বা -> Smart Kar Row switches to post-mark row (still 8 total rows, no double kar)
  ed.insertChar("\u09BE", "sign");
  const afterBa = buildWriteRows({ page: 1, suggestions: ["বাবা"], signPreview: ed.getSignPreviewState() });
  assert.equal(afterBa.length, 8);
  assert.equal(afterBa[2].some((k) => k.output === "\u09BE"), false);
  assert.equal(afterBa[2].some((k) => k.display === "বাং"), true);

  // Compose ব্যাকরণ using 1-tap য-ফলা (ব্য) and স্বাধীন using 1-tap ব-ফলা (স্ব)
  const wordEd = new Editor();
  wordEd.insertChar("ব", "consonant");
  assert.equal(wordEd.insertChar("\u09CD\u09AF", "fola").ok, true); // ব্য
  assert.equal(wordEd.getSignPreviewState().signBase, "ব্য");
  wordEd.insertChar("\u09BE", "sign"); // ব্যা
  wordEd.insertChar("ক", "consonant");
  wordEd.insertChar("র", "consonant");
  wordEd.insertChar("ণ", "consonant");
  assert.equal(wordEd.getPlainText(), "ব্যাকরণ");

  const swEd = new Editor();
  swEd.insertChar("স", "consonant");
  assert.equal(swEd.insertChar("\u09CD\u09AC", "fola").ok, true); // স্ব
  assert.equal(swEd.getSignPreviewState().signBase, "স্ব");
  swEd.insertChar("\u09BE", "sign"); // স্বা
  swEd.insertChar("ধ", "consonant");
  swEd.insertChar("\u09C0", "sign");
  swEd.insertChar("ন", "consonant");
  assert.equal(swEd.getPlainText(), "স্বাধীন");

  // Page 2 keeps attached post-marks বাং, বাঃ, বাঁ safely when canAttachMark=true
  const p2AfterBa = buildWriteRows({ page: 2, suggestions: [], signPreview: ed.getSignPreviewState() });
  assert.ok(p2AfterBa.flat().some((k) => k.display === "বাং"));
  assert.equal(p2AfterBa.flat().some((k) => (k.display || "").includes("\u25CC")), false);

  // Both simple & full modes keep Quick Call at END of Row 0 and unified 10-item action row
  const simpleWrite = buildWriteRows({ page: 1, suggestions: [], boardMode: "simple" });
  assert.equal(simpleWrite[0][simpleWrite[0].length - 1].cmd, "quick_call");
  assert.equal(simpleWrite[simpleWrite.length - 1].length, 10);
});

run("Smart Write KLM benchmark improves everyday typing speed and predicts আমি তোমাকে ভালোবাসি। cleanly", () => {
  const love = predictSmartWriteKlmSentence({
    sentence: "আমি তোমাকে ভালোবাসি।",
    words,
    bigram,
    dwellMs: 1000,
    writeLayout: "frequency",
  });
  assert.equal(love.text, "আমি তোমাকে ভালোবাসি।");
  // Row 0 END emergency ডাকুন preserves fast Col 0..4 suggestion picks (faster typing, less accidental call)
  assert.ok(love.estimatedMs <= 26000, `Expected <= 26s, got ${love.estimatedMs}ms`);

  const oldNoPred = predictKlmSentence({
    sentence: "আমি এখন ভালো আছি।",
    layoutMode: "frequency_only",
    words,
    bigram,
    dwellMs: 1000,
  });
  const smartNoPred = predictSmartWriteKlmSentence({
    sentence: "আমি এখন ভালো আছি।",
    usePrediction: false,
    words,
    bigram,
    dwellMs: 1000,
  });
  assert.ok(smartNoPred.estimatedMs < oldNoPred.estimatedMs);
  assert.equal(smartNoPred.text, "আমি এখন ভালো আছি।");
});

run("Row 0 suggestion pagination (আরও শব্দ 6-10 / আগের ৫) & short voice label work cleanly", () => {
  assert.equal(
    formatShortVoiceLabel({
      name: "Microsoft নবনিতা Online (Natural) - Bangla (Bangladesh)",
      lang: "bn-BD",
    }),
    "নবনিতা (bn-BD)"
  );

  // <= 5 suggestions -> [3 words] on Row 1 (NO ডাকুন on suggestion row; ডাকুন lives in Row 0 Quick Replies!)
  const w5 = buildWriteRows({ page: 1, suggestions: ["আমি", "আমার", "আমাকে"], suggestionPage: 0 });
  assert.equal(w5[0][4].cmd, "quick_call");
  assert.equal(w5[1].length, 3);
  assert.equal(w5[1].some((k) => k.cmd === "quick_call"), false);
  assert.equal(w5[1].some((k) => k.cmd === "more_words"), false);

  // > 5 suggestions -> [1-5, আরও], and page 1 shows [6-10, আগের ৫] (excluding Row-0 quick-reply words)
  const top10 = ["আমি", "আমার", "আমাকে", "ডাক্তার", "মা", "দিন", "খাবো", "কেমন", "ওষুধ", "লাগছে", "পানি"];
  const p0 = buildWriteRows({ page: 1, suggestions: top10, suggestionPage: 0 });
  assert.equal(p0[1].length, 6);
  assert.equal(p0[1][4].word, "মা");
  assert.equal(p0[1][5].cmd, "more_words");
  assert.equal(p0[1][5].display, "আরও");

  const p1 = buildWriteRows({ page: 1, suggestions: top10, suggestionPage: 1 });
  assert.equal(p1[1].length, 6);
  assert.deepEqual(
    p1[1].slice(0, 5).map((k) => k.word),
    ["দিন", "খাবো", "কেমন", "ওষুধ", "লাগছে"]
  );
  assert.equal(p1[1][5].cmd, "more_words");
  assert.equal(p1[1][5].display, "আগের ৫");
});

run("Audit fixes: Full board quick_call, post-danda prediction, clearAll style reset, TTS canceled guard, Bangla digits", () => {
  // 1. Emergency ডাকুন sits at END of Row 0 on Full & Simple boards (Page 1 & Page 2)
  const wFull1 = buildWriteRows({ page: 1, suggestions: ["আমি"], boardMode: "full" })[0];
  const wFull2 = buildWriteRows({ page: 2, suggestions: ["আমি"], boardMode: "full" })[0];
  const wSimp1 = buildWriteRows({ page: 1, suggestions: ["আমি"], boardMode: "simple" })[0];
  const wSimp2 = buildWriteRows({ page: 2, suggestions: ["আমি"], boardMode: "simple" })[0];
  assert.equal(wFull1[wFull1.length - 1].cmd, "quick_call");
  assert.equal(wFull2[wFull2.length - 1].cmd, "quick_call");
  assert.equal(wSimp1[wSimp1.length - 1].cmd, "quick_call");
  assert.equal(wSimp2[wSimp2.length - 1].cmd, "quick_call");

  // 2. Post-punctuation sentence starters (আমি। -> starters, not empty [])
  const afterDanda = suggestLocal("আমি।", "", words, bigram, 5);
  assert.equal(afterDanda.length, 5);
  assert.equal(afterDanda[0], "আমি");
  const afterQ = suggestLocal("", "আছেন?", words, bigram, 5);
  assert.equal(afterQ[0], "আমি");

  // 3. clearAll resets activeStyle, undo restores it
  const ed = new Editor();
  ed.toggleStyle("bold");
  ed.toggleStyle("italic");
  ed.insertChar("ক", "consonant");
  assert.deepEqual(ed.getActiveStyle(), { bold: true, italic: true, underline: false });
  ed.clearAll();
  assert.deepEqual(ed.getActiveStyle(), { bold: false, italic: false, underline: false });
  ed.undo();
  assert.equal(ed.getPlainText(), "ক");
  assert.deepEqual(ed.getActiveStyle(), { bold: true, italic: true, underline: false });

  // 4. Practice Page 1 & 2 omit duplicate menu and always keep ডাকুন at end
  const p1 = buildPracticeRows({ page: 1, suggestions: [], layoutMode: "frequency_prediction" });
  const p2 = buildPracticeRows({ page: 2, suggestions: [], layoutMode: "frequency_prediction" });
  assert.equal(p1[p1.length - 1].some((k) => k.cmd === "menu"), false);
  assert.equal(p2[p2.length - 1].some((k) => k.cmd === "menu"), false);
  assert.equal(p1[p1.length - 1][p1[p1.length - 1].length - 1].cmd, "quick_call");
  assert.equal(p2[p2.length - 1][p2[p2.length - 1].length - 1].cmd, "quick_call");

  // 5. BanglaTTS ignores benign canceled/interrupted error codes
  class MockUtt {
    constructor(text) {
      this.text = text;
      this.onend = null;
      this.onerror = null;
    }
  }
  const spoken = [];
  const tts = new BanglaTTS({
    synth: {
      getVoices: () => [{ name: "Test BN", lang: "bn-BD", voiceURI: "bn" }],
      addEventListener: () => {},
      removeEventListener: () => {},
      cancel: () => {},
      speak: (u) => spoken.push(u),
    },
    UtteranceCtor: MockUtt,
    AudioCtor: null,
  });
  tts.speak("আমি");
  spoken[0].onerror({ error: "canceled" });
  assert.equal(tts.state, "ready");
  tts.destroy();

  // 6. Bangla digit formatter
  assert.equal(toBnDigits("12/20 (1000 ms)"), "১২/২০ (১০০০ ms)");
});

console.log("\nAll Step A-C enhancement tests passed!");
