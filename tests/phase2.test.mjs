import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { suggestLocal } from "../js/predictor.js";
import { BanglaTTS } from "../js/tts.js";
import { Editor } from "../js/editor.js";
import { normalizeBangla } from "../js/bangla.js";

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

run("Lexicon files load cleanly with canonical Bangla normalization", () => {
  assert.ok(words.length >= 300, `Expected >= 300 words, got ${words.length}`);
  assert.ok(Object.keys(bigram).length >= 50, "Expected >= 50 bigrams");

  for (const w of words) {
    assert.equal(w.t, normalizeBangla(w.t), `Unnormalized word: ${w.t}`);
    assert.ok(w.f >= 1);
  }
  for (const pair of Object.keys(bigram)) {
    assert.equal(pair, normalizeBangla(pair), `Unnormalized bigram: ${pair}`);
  }
});

run("Empty editor suggests everyday AAC starters", () => {
  const res = suggestLocal("", "", words, bigram, 5);
  assert.equal(res.length, 5);
  assert.equal(res[0], "আমি");
  assert.ok(res.includes("আমার"));
  assert.ok(res.includes("ডাক্তার"));
});

run("Bigram context outranks raw unigram frequency when prefix is empty", () => {
  const res = suggestLocal("", "পানি", words, bigram, 5);
  assert.ok(res.length > 0);
  // "পানি খাবো" and "পানি দিন" are attested bigrams, should beat generic "আমি"/"আমার"
  assert.ok(res[0] === "খাবো" || res[0] === "দিন", `Got: ${res.join(", ")}`);
  assert.ok(res.includes("খাবো"));
});

run("Prefix completion matches Figure 3 flow (খা -> খাবো, খাব -> খাবো/খাবার/খাব)", () => {
  const s1 = suggestLocal("খা", "পানি", words, bigram, 5);
  assert.equal(s1[0], "খাবো");
  assert.ok(s1.includes("খাব"));
  assert.ok(s1.includes("খাই"));
  assert.ok(s1.includes("খাচ্ছি"));

  const s2 = suggestLocal("খাব", "পানি", words, bigram, 5);
  assert.equal(s2[0], "খাবো");
  assert.ok(s2.includes("খাব"));
  assert.ok(s2.includes("খাবার"));
});

run("Predictor normalizes decomposed nukta input and handles unknown prefixes safely", () => {
  const decomposedPrefix = "প\u09A1\u09BC"; // প + ড + ়
  const res = suggestLocal(decomposedPrefix, "", words, bigram, 5);
  assert.ok(res.some((w) => w.startsWith("পড়")), `Expected পড়* match, got: ${res.join(", ")}`);

  const none = suggestLocal("তামীম", "", words, bigram, 5);
  assert.deepEqual(none, []);
});

run("Editor + Predictor round-trip: type prefix, accept word, undo restores prefix", () => {
  const ed = new Editor();
  for (const [ch, type] of [
    ["আ", "vowel"],
    ["ম", "consonant"],
    ["\u09BF", "sign"],
  ]) {
    ed.insertChar(ch, type);
  }
  ed.insertSpace();
  ed.insertChar("প", "consonant");
  ed.insertChar("\u09BE", "sign");
  ed.insertChar("ন", "consonant");
  ed.insertChar("\u09BF", "sign");
  ed.insertSpace();
  ed.insertChar("খ", "consonant");
  ed.insertChar("\u09BE", "sign");

  const sug = suggestLocal(ed.getPrefix(), ed.getPrevWord(), words, bigram, 5);
  assert.equal(sug[0], "খাবো");

  ed.acceptSuggestion(sug[0], 99);
  assert.equal(ed.getPlainText(), "আমি পানি খাবো ");

  ed.undo();
  assert.equal(ed.getPlainText(), "আমি পানি খা");
  const sugAfterUndo = suggestLocal(ed.getPrefix(), ed.getPrevWord(), words, bigram, 5);
  assert.equal(sugAfterUndo[0], "খাবো");
});

run("BanglaTTS prefers bn-BD voice, handles voiceschanged, speaking/done/error, and unavailable fallback", () => {
  class MockUtterance {
    constructor(text) {
      this.text = text;
      this.voice = null;
      this.lang = "";
      this.rate = 1;
      this.onend = null;
      this.onerror = null;
    }
  }

  let voices = [];
  let listeners = {};
  let spoken = [];
  const mockSynth = {
    getVoices: () => voices,
    addEventListener: (ev, fn) => {
      listeners[ev] = fn;
    },
    removeEventListener: () => {},
    cancel: () => {},
    speak: (utt) => {
      spoken.push(utt);
    },
  };

  const states = [];
  const tts = new BanglaTTS({
    synth: mockSynth,
    UtteranceCtor: MockUtterance,
    AudioCtor: null,
    onStateChange: (s) => states.push(s),
  });

  // Initially loading because voices = []
  assert.equal(tts.state, "loading");

  // Voices arrive with English + bn-IN + bn-BD
  voices = [
    { name: "English US", lang: "en-US", voiceURI: "en" },
    { name: "Bangla India", lang: "bn-IN", voiceURI: "bn-in" },
    { name: "Bangla BD", lang: "bn-BD", voiceURI: "bn-bd" },
  ];
  listeners.voiceschanged();
  assert.equal(tts.state, "ready");
  assert.equal(tts.getBestVoice().lang, "bn-BD");

  // Empty text rejected cleanly
  const emptyRes = tts.speak("   ");
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.reason, "empty");

  // Speak valid Bangla text
  const spRes = tts.speak("আমি পানি খাবো");
  assert.equal(spRes.ok, true);
  assert.equal(tts.state, "speaking");
  assert.equal(spoken[0].voice.lang, "bn-BD");

  spoken[0].onend();
  assert.equal(tts.state, "done");

  // Error never freezes
  tts.speak("ডাক্তার ডাকুন");
  spoken[1].onerror({ error: "synthesis-failed" });
  assert.equal(tts.state, "error");

  // Unavailable Bangla voice device
  const noBanglaSynth = {
    getVoices: () => [{ name: "English", lang: "en-US", voiceURI: "en" }],
    addEventListener: () => {},
    removeEventListener: () => {},
    cancel: () => {},
    speak: () => {},
  };
  const ttsNoBn = new BanglaTTS({
    synth: noBanglaSynth,
    UtteranceCtor: MockUtterance,
    AudioCtor: null,
    onStateChange: () => {
      // Regression check: calling getStatusSummary inside onStateChange must never recurse
      ttsNoBn.getStatusSummary();
    },
  });
  ttsNoBn.refreshVoices({ finalCheck: true });
  const unavailRes = ttsNoBn.speak("আমি ভালো আছি");
  assert.equal(unavailRes.ok, false);
  assert.equal(unavailRes.reason, "unavailable");
  assert.equal(ttsNoBn.state, "unavailable");
  tts.destroy();
  ttsNoBn.destroy();
});

console.log("\nAll Phase 2 tests passed!");
