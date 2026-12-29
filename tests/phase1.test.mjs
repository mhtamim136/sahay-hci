import assert from "node:assert/strict";
import {
  PAGE_1_ROWS,
  PAGE_2_ROWS,
  buildWriteRows,
  buildMenuRows,
  buildClearConfirmRows,
  getInventoryEntries,
} from "../js/layout.js";
import { Editor } from "../js/editor.js";
import { Logger } from "../js/logger.js";
import { Scanner } from "../js/scanner.js";
import { DEFAULT_SETTINGS, sanitizeSettings } from "../js/storage.js";
import { normalizeBangla } from "../js/bangla.js";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

/* 1. Layout & Frozen Character Inventory */
run("Inventory matches Section 6.7 exact counts & NFC normalization", () => {
  const entries = getInventoryEntries();
  const p1 = entries.filter((e) => e.page === 1);
  const p2 = entries.filter((e) => e.page === 2);

  // Page 1: 32 chars in rows 1-4 + 2 punct (।, ?) in row 5 = 34
  assert.equal(p1.length, 34);
  // Page 2: 32 chars in rows 1-4 + 3 conjuncts in row 5 + 1 punct (।) in row 5 = 36
  assert.equal(p2.length, 36);

  // Every character output in inventory (excluding row 5 । repeat) is unique
  const nonRow5CmdPunct = entries.filter((e) => !(e.page === 2 && e.row === 5 && e.col === 8));
  const uniqueOutputs = new Set(nonRow5CmdPunct.map((e) => e.output));
  assert.equal(uniqueOutputs.size, nonRow5CmdPunct.length);

  // Vowel signs keep display label on sample ক while output is bare sign
  const aa = p1.find((e) => e.row === 1 && e.col === 1);
  assert.equal(aa.display, "কা");
  assert.equal(aa.output, "\u09BE");

  const ii = p1.find((e) => e.row === 1 && e.col === 6);
  assert.equal(ii.display, "কি");
  assert.equal(ii.output, "\u09BF");

  // Canonical Bangla normalization check for ড় and য় (precomposed single codepoint)
  const rra = p2.find((e) => e.row === 4 && e.col === 1);
  assert.equal(rra.output, "\u09DC");
  assert.equal(normalizeBangla("\u09A1\u09BC"), "\u09DC");
  assert.equal(normalizeBangla("\u09AF\u09BC"), "\u09DF");

  // Write rows build cleanly (Feature 2): Row 0 Quick Replies, Row 1 Suggestions,
  // Row 2 reserved Smart Kar [], Rows 3..6 letter rows, Row 7 unified 10-item action row
  const w1 = buildWriteRows({ page: 1, suggestions: [] });
  assert.equal(w1.length, 8);
  assert.equal(w1[0].length, 5);
  assert.equal(w1[0][0].display, "হ্যাঁ");
  assert.equal(w1[0][4].cmd, "quick_call");
  assert.deepEqual(w1[1], []);
  assert.deepEqual(w1[2], []);
  assert.equal(w1[7].length, 10);
  assert.equal(w1[7][0].cmd, "space");
  assert.equal(w1[7].some((k) => k.cmd === "undo"), true);
  assert.equal(w1[7].some((k) => k.cmd === "more_actions"), true);

  const menuWrite = buildMenuRows("write");
  assert.equal(menuWrite.length, 3);
  assert.equal(menuWrite[0].length, 5);
  assert.equal(menuWrite[1].some((k) => k.cmd === "export_pdf"), true);
  assert.equal(menuWrite[1].some((k) => k.cmd === "export_docx"), true);
  assert.equal(menuWrite[1].some((k) => k.cmd === "format_menu"), true);
  assert.equal(menuWrite[1].some((k) => k.cmd === "adaptive_menu"), true);
  assert.equal(menuWrite[2].some((k) => k.cmd === "quick_call"), true);

  // Outside Write (e.g. Settings), PDF/Word/Format are hidden for a calm unclipped menu
  const menuSettings = buildMenuRows("settings");
  assert.equal(menuSettings.length, 2);
  assert.equal(menuSettings[0].length, 5);
  assert.equal(menuSettings[1].some((k) => k.cmd === "export_pdf"), false);
  assert.equal(menuSettings[1].some((k) => k.cmd === "export_docx"), false);
  assert.equal(menuSettings[1].some((k) => k.cmd === "format_menu"), false);
  assert.equal(menuSettings[1].some((k) => k.cmd === "quick_call"), true);

  const confirm = buildClearConfirmRows();
  assert.equal(confirm[0][0].cmd, "cancel_clear");
  assert.equal(confirm[0][1].cmd, "confirm_clear");
});

/* 2. Editor grapheme clusters, validation, suggestion replace, undo */
run("Editor types & deletes whole grapheme clusters (ক্ষ, কি, স্ত্রী, আঁকা)", () => {
  const ed = new Editor();

  // Typing ক + ্ + ষ = ক্ষ, delete in 1 backspace
  assert.equal(ed.insertChar("ক", "consonant", 1).ok, true);
  assert.equal(ed.insertChar("\u09CD", "hasanta", 2).ok, true);
  assert.equal(ed.insertChar("ষ", "consonant", 3).ok, true);
  assert.equal(ed.getPlainText(), "ক্ষ");
  assert.equal(ed.backspace().deleted, "ক্ষ");
  assert.equal(ed.getPlainText(), "");

  // Typing কি, delete in 1 backspace
  ed.insertChar("ক", "consonant", 4);
  ed.insertChar("\u09BF", "sign", 5);
  assert.equal(ed.getPlainText(), "কি");
  assert.equal(ed.backspace().deleted, "কি");
  assert.equal(ed.getPlainText(), "");

  // Typing স্ত্রী, delete in 1 backspace
  ed.insertChar("স্ত", "conjunct", 6);
  ed.insertChar("\u09CD", "hasanta", 7);
  ed.insertChar("র", "consonant", 8);
  ed.insertChar("\u09C0", "sign", 9);
  assert.equal(ed.getPlainText(), "স্ত্রী");
  assert.equal(ed.backspace().deleted, "স্ত্রী");
  assert.equal(ed.getPlainText(), "");

  // Typing পড়া and খাওয়া (verifies ড় and য় keep canonical single-codepoint consonant status)
  ed.insertChar("প", "consonant");
  ed.insertChar("ড়", "consonant");
  ed.insertChar("\u09BE", "sign");
  assert.equal(ed.getPlainText(), "পড়া");
  assert.equal(ed.backspace().deleted, "ড়া");
  ed.clearAll();
  ed.insertChar("খ", "consonant");
  ed.insertChar("\u09BE", "sign");
  ed.insertChar("ও", "vowel");
  ed.insertChar("য়", "consonant");
  ed.insertChar("\u09BE", "sign");
  assert.equal(ed.getPlainText(), "খাওয়া");
});

run("Editor blocks invalid vowel signs & hasanta, allows valid chandrabindu/anusvara", () => {
  const ed = new Editor();

  // Standalone vowel sign at start blocked
  assert.equal(ed.insertChar("\u09BE", "sign").ok, false);
  // Hasanta at start blocked
  assert.equal(ed.insertChar("\u09CD", "hasanta").ok, false);
  // Chandrabindu at start blocked
  assert.equal(ed.insertChar("\u0981", "chandrabindu").ok, false);

  // Vowel sign after independent vowel blocked
  assert.equal(ed.insertChar("অ", "vowel").ok, true);
  assert.equal(ed.insertChar("\u09BE", "sign").ok, false);
  // Hasanta after independent vowel blocked
  assert.equal(ed.insertChar("\u09CD", "hasanta").ok, false);
  // Anusvara after independent vowel allowed (অংশ)
  assert.equal(ed.insertChar("\u0982", "post_mark").ok, true);
  assert.equal(ed.getPlainText(), "অং");

  // Chandrabindu after independent vowel allowed (আঁকা)
  ed.clearAll();
  assert.equal(ed.insertChar("আ", "vowel").ok, true);
  assert.equal(ed.insertChar("\u0981", "chandrabindu").ok, true);
  assert.equal(ed.insertChar("ক", "consonant").ok, true);
  assert.equal(ed.insertChar("\u09BE", "sign").ok, true);
  assert.equal(ed.getPlainText(), "আঁকা");

  // Vowel sign right after hasanta blocked
  ed.clearAll();
  ed.insertChar("ক", "consonant");
  ed.insertChar("\u09CD", "hasanta");
  assert.equal(ed.insertChar("\u09BE", "sign").ok, false);
  assert.equal(ed.insertChar("\u09CD", "hasanta").ok, false);
});

run("Editor suggestion replacement, undo, and selection-undone tracking", () => {
  const undoneEvents = [];
  const ed = new Editor({
    onSelectionUndone: (ids, via) => undoneEvents.push({ ids, via }),
  });

  ed.insertChar("আ", "vowel", 1);
  ed.insertChar("ম", "consonant", 2);
  ed.insertChar("\u09BF", "sign", 3);
  ed.insertSpace(4);
  ed.insertChar("প", "consonant", 5);
  ed.insertChar("\u09BE", "sign", 6);
  ed.insertChar("ন", "consonant", 7);
  ed.insertChar("\u09BF", "sign", 8);
  ed.insertSpace(9);
  ed.insertChar("খ", "consonant", 10);
  ed.insertChar("\u09BE", "sign", 11);

  assert.equal(ed.getPrevWord(), "পানি");
  assert.equal(ed.getPrefix(), "খা");

  ed.acceptSuggestion("খাবো", 12);
  assert.equal(ed.getPlainText(), "আমি পানি খাবো ");
  assert.equal(ed.getPrevWord(), "খাবো");
  assert.equal(ed.getPrefix(), "");

  // Undo restores "আমি পানি খা" and marks selection 12 undone
  const undoRes = ed.undo();
  assert.equal(undoRes.ok, true);
  assert.equal(ed.getPlainText(), "আমি পানি খা");
  assert.deepEqual(undoneEvents[0], { ids: [12], via: "undo" });

  // Clear all can also be undone
  ed.clearAll();
  assert.equal(ed.getPlainText(), "");
  ed.undo();
  assert.equal(ed.getPlainText(), "আমি পানি খা");
});

/* 3. Scanner state machine with deterministic fake clock */
function createHarness(initialRows, { dwell = 1000, settleMs = 350 } = {}) {
  let now = 0;
  let nextTid = 1;
  const timers = new Map();
  const calls = [];
  const selected = [];
  const logger = new Logger({ sessionLabel: "hand" });

  const ui = {
    showRow: (r) => calls.push(["row", r]),
    showCell: (r, c) => calls.push(["cell", r, c]),
    flash: (r, c) => calls.push(["flash", r, c]),
    showPaused: (why) => calls.push(["paused", why]),
    showAsleep: (why) => calls.push(["asleep", why]),
    clear: () => calls.push(["clear"]),
  };

  const scanner = new Scanner({
    rows: initialRows,
    ui,
    dwell,
    settleMs,
    logger,
    clock: () => now,
    setTimer: (fn, ms) => {
      const id = nextTid++;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
    onSelect: (item, meta) => {
      selected.push({ item, meta });
      if (item.cmd === "pause") return "pause";
      if (item.cmd === "navigate") return "navigate";
      return "continue";
    },
  });

  const advance = (ms) => {
    const target = now + ms;
    while (true) {
      let earliest = null;
      for (const [id, t] of timers.entries()) {
        if (t.at <= target && (!earliest || t.at < earliest.t.at)) {
          earliest = { id, t };
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      now = earliest.t.at;
      earliest.t.fn();
    }
    now = target;
  };

  return { scanner, calls, selected, logger, advance };
}

run("Scanner skips empty Row 0, pauses after 3 idle passes with showAsleep, wakes safely", () => {
  const rows = [
    [], // empty suggestion row
    [{ kind: "char", output: "ক", display: "ক" }, { kind: "char", output: "র", display: "র" }],
    [{ kind: "char", output: "ব", display: "ব" }, { kind: "char", output: "স", display: "স" }],
  ];
  const h = createHarness(rows, { dwell: 1000, settleMs: 350 });
  h.scanner.start();

  // Immediately skips row 0 -> shows row 1
  assert.deepEqual(h.calls.at(-1), ["row", 1]);
  h.advance(1000);
  assert.deepEqual(h.calls.at(-1), ["row", 2]);

  // Pass 2
  h.advance(1000);
  assert.deepEqual(h.calls.at(-1), ["row", 1]);
  h.advance(1000);
  assert.deepEqual(h.calls.at(-1), ["row", 2]);

  // Pass 3
  h.advance(1000);
  assert.deepEqual(h.calls.at(-1), ["row", 1]);
  h.advance(1000);
  assert.deepEqual(h.calls.at(-1), ["row", 2]);

  // After 3rd pass finishes -> sleeps visibly
  h.advance(1000);
  assert.equal(h.scanner.asleep, true);
  assert.deepEqual(h.calls.at(-1), ["asleep", "idle_3_passes"]);

  // Next press wakes ONLY (selects nothing), highlights row 1
  h.scanner.onSwitch();
  assert.equal(h.scanner.asleep, false);
  assert.equal(h.selected.length, 0);
  assert.deepEqual(h.calls.at(-1), ["row", 1]);
});

run("Scanner gives 1.5x first cell dwell, escapes after 2 idle col passes, respects settle pause", () => {
  const rows = [
    [{ kind: "char", output: "ক", display: "ক" }, { kind: "char", output: "র", display: "র" }],
  ];
  const h = createHarness(rows, { dwell: 1000, settleMs: 350 });
  h.scanner.start();
  assert.deepEqual(h.calls.at(-1), ["row", 0]);

  // Enter column scan
  h.scanner.onSwitch();
  assert.deepEqual(h.calls.at(-1), ["cell", 0, 0]);

  // At 1400ms still on cell (0,0) because first cell = 1500ms
  h.advance(1400);
  assert.deepEqual(h.calls.at(-1), ["cell", 0, 0]);
  h.advance(100);
  assert.deepEqual(h.calls.at(-1), ["cell", 0, 1]);

  // Select cell (0,1)
  h.scanner.onSwitch();
  assert.equal(h.selected.length, 1);
  assert.equal(h.selected[0].item.output, "র");

  // During 350ms settle pause, stray switch is ignored
  h.advance(100);
  h.scanner.onSwitch();
  assert.equal(h.logger.getEvents().some((e) => e.event_type === "press_ignored"), true);

  // After settle finishes (250ms more), restarts on Row 0
  h.advance(250);
  assert.deepEqual(h.calls.at(-1), ["row", 0]);

  // Enter col scan and wait 2 full passes -> returns to row scan
  h.scanner.onSwitch(); // col 0 (1500ms)
  h.advance(1500);      // col 1 (1000ms)
  h.advance(1000);      // pass 2 col 0 (1500ms)
  h.advance(1500);      // pass 2 col 1 (1000ms)
  h.advance(1000);      // escapes back to row 0
  assert.equal(h.scanner.state, "ROW");
  assert.deepEqual(h.calls.at(-1), ["row", 0]);
});

run("Scanner pause state only resumes on next press and never selects", () => {
  const rows = [[{ kind: "cmd", cmd: "pause", display: "বিরতি" }]];
  const h = createHarness(rows, { dwell: 1000, settleMs: 350 });
  h.scanner.start();
  h.scanner.onSwitch(); // row 0 -> col 0
  h.scanner.onSwitch(); // select pause
  assert.equal(h.scanner.paused, true);

  // Advancing time does nothing while paused
  const countBefore = h.calls.length;
  h.advance(5000);
  assert.equal(h.calls.length, countBefore);

  // Next press ONLY resumes, selects nothing
  h.scanner.onSwitch();
  assert.equal(h.scanner.paused, false);
  assert.equal(h.selected.length, 1);
  assert.deepEqual(h.calls.at(-1), ["row", 0]);
});

run("Scanner locks rows mid-cycle and applies pending rows on next cycle", () => {
  const rowsA = [[{ kind: "char", output: "ক", display: "ক" }]];
  const rowsB = [[{ kind: "char", output: "ব", display: "ব" }]];
  const h = createHarness(rowsA, { dwell: 1000, settleMs: 0 });
  h.scanner.start();
  h.scanner.onSwitch(); // enters col 0 of rowsA
  h.scanner.setRows(rowsB);
  assert.equal(h.scanner.rows[0][0].output, "ক"); // locked mid-cycle!
  h.scanner.onSwitch(); // selects ক, then starts next cycle
  assert.equal(h.selected[0].item.output, "ক");
  assert.equal(h.scanner.rows[0][0].output, "ব"); // applied at next cycle
});

/* 4. Logger & Settings */
run("Logger outputs UTF-8 BOM CSV and marks undone selections", () => {
  const log = new Logger({ sessionLabel: "foot" });
  log.log("press_received", { dwellMs: 1000 });
  log.log("item_selected", { dwellMs: 1000, row: 1, col: 0, itemLabel: "ক", selectionId: 7 });
  log.markSelectionUndone([7]);
  const csv = log.toCSV();
  assert.equal(csv.startsWith("\uFEFF"), true);
  assert.match(csv, /foot/);
  assert.match(csv, /7,true/);
});

run("Adaptive speed stays OFF by default until baseline is measured", () => {
  assert.equal(DEFAULT_SETTINGS.adaptiveEnabled, false);
  const bad = sanitizeSettings({ adaptiveEnabled: true, baselineSelMs: null });
  assert.equal(bad.adaptiveEnabled, false);
  const ok = sanitizeSettings({ adaptiveEnabled: true, baselineSelMs: 3200 });
  assert.equal(ok.adaptiveEnabled, true);
});

console.log("\nAll Phase 1 tests passed!");
