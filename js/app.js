/**
 * Sahay main application controller (Phase 3).
 * Connects global Space/Backspace listener, focus safety, Write scanner,
 * scannable Menu / Clear / Format / Adaptive overlays, Editor, offline Predictor,
 * TTS, Adaptive Speed, PDF & Word (.docx) exporters, and Logger.
 */

import { loadSettings, saveSettings, HIGHLIGHT_THEMES } from "./storage.js";
import {
  buildWriteRows,
  buildMenuRows,
  buildClearConfirmRows,
  buildFormatMenuRows,
  buildAdaptiveMenuRows,
} from "./layout.js";
import { Editor } from "./editor.js";
import { Logger } from "./logger.js";
import { Scanner } from "./scanner.js";
import { loadLexicon, suggestLocal } from "./predictor.js";
import { BanglaTTS } from "./tts.js";
import { AdaptiveController } from "./adaptive.js";
import { buildDocxBlob } from "./export_docx.js";
import { buildPdfBlob } from "./export_pdf.js";

let settings = loadSettings();
const logger = new Logger({
  sessionLabel: settings.sessionLabel,
  layoutMode: "frequency_prediction",
});

let currentTab = "write";
let writePage = 1;
let caregiverMode = false;
let activeOverlay = null; // null | "menu" | "confirm" | "format" | "adaptive"
let overlayScanner = null;
let placeholderScanner = null;
let placeholderGrid = { rowEls: [], cellEls: [] };
let feedbackTimer = null;
let flashTimer = null;

let lexicon = { words: [], bigram: {} };
let currentSuggestions = [];
let pendingGridRebuild = false;
let pendingRow0Render = false;
let pendingOverlayRows = null;

// DOM references
const dom = {
  tabs: [...document.querySelectorAll(".nav-tab")],
  views: {
    write: document.getElementById("view-write"),
    phrases: document.getElementById("view-phrases"),
    practice: document.getElementById("view-practice"),
    settings: document.getElementById("view-settings"),
    help: document.getElementById("view-help"),
  },
  editorOutput: document.getElementById("editor-output"),
  graphemeCount: document.getElementById("grapheme-count"),
  pillBold: document.getElementById("pill-bold"),
  pillItalic: document.getElementById("pill-italic"),
  pillUnderline: document.getElementById("pill-underline"),
  btnApplyLastWord: document.getElementById("btn-apply-lastword"),
  btnExportPdf: document.getElementById("btn-export-pdf"),
  btnExportDocx: document.getElementById("btn-export-docx"),
  kbdPageLabel: document.getElementById("kbd-page-label"),
  scanStateLabel: document.getElementById("scan-state-label"),
  keyboardRows: document.getElementById("keyboard-rows"),
  bannerPaused: document.getElementById("banner-paused"),
  bannerAsleep: document.getElementById("banner-asleep"),
  bannerCaregiver: document.getElementById("banner-caregiver"),
  bannerFeedback: document.getElementById("banner-feedback"),
  feedbackText: document.getElementById("feedback-text"),
  statusDwell: document.getElementById("status-dwell"),
  statusSwitchLabel: document.getElementById("status-switch-label"),
  statusTts: document.getElementById("status-tts"),
  statusAdaptive: document.getElementById("status-adaptive"),
  logCount: document.getElementById("log-count"),
  btnExportCsv: document.getElementById("btn-export-csv"),
  btnCaregiverToggle: document.getElementById("btn-caregiver-toggle"),
  btnExitCaregiver: document.getElementById("btn-exit-caregiver"),
  btnResumeBanner: document.getElementById("btn-resume-banner"),
  btnWakeBanner: document.getElementById("btn-wake-banner"),
  btnSimSwitch: document.getElementById("btn-sim-switch"),
  overlayMenu: document.getElementById("overlay-menu"),
  menuRows: document.getElementById("menu-rows"),
  overlayConfirm: document.getElementById("overlay-confirm"),
  confirmRows: document.getElementById("confirm-rows"),
  overlayFormat: document.getElementById("overlay-format"),
  formatRows: document.getElementById("format-rows"),
  formatPreviewLine: document.getElementById("format-preview-line"),
  overlayAdaptive: document.getElementById("overlay-adaptive"),
  adaptiveRows: document.getElementById("adaptive-rows"),
  adaptiveOverlayDesc: document.getElementById("adaptive-overlay-desc"),
};

function updateTtsStatus(state) {
  if (!dom.statusTts) return;
  const info = tts.getStatusSummary();
  if (state === "speaking") {
    dom.statusTts.textContent = "🔊 কথা বলছে…";
  } else if (info.hasBanglaVoice) {
    dom.statusTts.textContent = `ভয়েস: প্রস্তুত (${info.voiceName})`;
  } else if (state === "loading") {
    dom.statusTts.textContent = "ভয়েস: খুঁজছে…";
  } else {
    dom.statusTts.textContent = "ভয়েস: পাওয়া যায়নি";
  }
}

const tts = new BanglaTTS({
  preferredVoiceURI: settings.voiceURI,
  onStateChange: (state, meta) => {
    updateTtsStatus(state);
    if (state === "error" && meta?.error) {
      showFeedback("স্পিচ প্লে করতে সমস্যা হয়েছে (ভয়েস অকার্যকর)।", true);
    }
  },
});
const adaptive = new AdaptiveController({
  enabled: settings.adaptiveEnabled,
  baseline: settings.baseline,
  onBaselineReady: (baseline) => {
    settings = saveSettings({
      ...settings,
      baseline,
      baselineSelMs: baseline.baseSelMs,
    });
    applyVisualSettings(settings);
    showFeedback(
      `✅ Baseline সম্পন্ন! গড় সময় ${(baseline.baseSelMs / 1000).toFixed(1)} সে. — এখন অ্যাডাপটিভ গতি চালু করতে পারবেন।`
    );
  },
  onDwellChange: (newDwell, oldDwell, info) => {
    writeScanner?.setDwell(newDwell);
    settings = saveSettings({ ...settings, dwellMs: newDwell });
    logger.log("dwell_changed", {
      dwellMs: newDwell,
      note: `from=${oldDwell};errors=${info.errors};medSelMs=${info.medSelMs};medRatio=${info.medRatio}`,
    });
    applyVisualSettings(settings);
    updateLogCount();
    const msg =
      newDwell < oldDwell
        ? `⚡ আপনার দক্ষতা বেড়েছে — স্ক্যান গতি এখন ${(newDwell / 1000).toFixed(2)} সে. (${newDwell} ms)`
        : `🐢 ভুল এড়াতে স্ক্যান গতি সহজ করা হয়েছে: ${(newDwell / 1000).toFixed(2)} সে. (${newDwell} ms)`;
    showFeedback(msg);
  },
});

const editor = new Editor({
  onSelectionUndone: (ids, via) => {
    adaptive.markUndone(ids);
    logger.markSelectionUndone(ids);
    logger.log("undo", {
      dwellMs: writeScanner?.dwell ?? settings.dwellMs,
      note: `via=${via};ids=${ids.join(",")}`,
    });
    updateLogCount();
  },
});

function applyVisualSettings(s) {
  const root = document.documentElement;
  const theme = HIGHLIGHT_THEMES[s.highlightTheme] || HIGHLIGHT_THEMES.amber;
  const borderWidth = s.highlightSize === "extra" ? "6px" : s.highlightSize === "normal" ? "3px" : "4px";

  root.style.setProperty("--kbd-font", `'${s.kbdFont}', 'Nirmala UI', sans-serif`);
  root.style.setProperty("--kbd-size", `${s.kbdFontSize}px`);
  root.style.setProperty("--editor-font", `'${s.editorFont}', 'Nirmala UI', sans-serif`);
  root.style.setProperty("--editor-size", `${s.editorFontSize}px`);
  root.style.setProperty("--hl-row-border", theme.rowBorder);
  root.style.setProperty("--hl-row-glow", theme.rowGlow);
  root.style.setProperty("--hl-cell-bg", theme.cellBg);
  root.style.setProperty("--hl-cell-fg", theme.cellFg);
  root.style.setProperty("--hl-cell-ring", theme.cellRing);
  root.style.setProperty("--hl-border-width", borderWidth);

  dom.statusDwell.textContent = `স্ক্যান গতি: ${(s.dwellMs / 1000).toFixed(2)} সে. (${s.dwellMs} ms)`;
  dom.statusSwitchLabel.textContent = `সেশন লেবেল: ${s.sessionLabel === "foot" ? "পা (সেটিংস)" : "হাত (সেটিংস)"}`;
  updateAdaptiveStatusLabel();
}

function updateAdaptiveStatusLabel() {
  if (!dom.statusAdaptive) return;
  if (adaptive.calibrating) {
    dom.statusAdaptive.textContent = `অ্যাডাপটিভ: Baseline চলছে (${adaptive.calibrationSamples.length}/10)`;
  } else if (adaptive.enabled) {
    dom.statusAdaptive.textContent = `অ্যাডাপটিভ গতি: চালু (Base ${(settings.baselineSelMs / 1000).toFixed(1)}s)`;
  } else if (settings.baseline) {
    dom.statusAdaptive.textContent = `অ্যাডাপটিভ গতি: বন্ধ (Baseline প্রস্তুত)`;
  } else {
    dom.statusAdaptive.textContent = "অ্যাডাপটিভ গতি: বন্ধ (Baseline বাকি)";
  }
}

function showFeedback(message, isWarning = false) {
  clearTimeout(feedbackTimer);
  dom.feedbackText.textContent = message;
  dom.bannerFeedback.classList.remove("is-hidden", "state-banner--toast", "state-banner--warn");
  dom.bannerFeedback.classList.add(isWarning ? "state-banner--warn" : "state-banner--toast");
  feedbackTimer = setTimeout(() => {
    dom.bannerFeedback.classList.add("is-hidden");
  }, 3200);
}

function updateLogCount() {
  dom.logCount.textContent = String(logger.getEvents().length);
}

function renderEditor() {
  const runs = editor.getRuns();
  dom.editorOutput.innerHTML = "";
  if (runs.length === 0) {
    const ph = document.createElement("span");
    ph.className = "editor-placeholder";
    ph.textContent = "এখানে আপনার লেখা দেখা যাবে… শুরু করতে সুইচ (Space) চাপুন";
    dom.editorOutput.appendChild(ph);
  } else {
    for (const run of runs) {
      const span = document.createElement("span");
      span.textContent = run.text;
      if (run.bold) span.style.fontWeight = "700";
      if (run.italic) span.style.fontStyle = "italic";
      if (run.underline) span.style.textDecoration = "underline";
      dom.editorOutput.appendChild(span);
    }
  }
  const cursor = document.createElement("span");
  cursor.className = "editor-cursor";
  cursor.setAttribute("aria-hidden", "true");
  dom.editorOutput.appendChild(cursor);

  const count = editor.getGraphemes().length;
  dom.graphemeCount.textContent = `${count} বর্ণ`;

  const st = editor.getActiveStyle();
  dom.pillBold.classList.toggle("is-on", st.bold);
  dom.pillItalic.classList.toggle("is-on", st.italic);
  dom.pillUnderline.classList.toggle("is-on", st.underline);
  dom.editorOutput.scrollTop = dom.editorOutput.scrollHeight;
}

function createKeyButton(item) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "scan-key";
  btn.tabIndex = -1; // Keep Space key dedicated to global single-switch listener

  if (item.kind === "suggestion") {
    btn.classList.add("scan-key--suggestion");
    btn.textContent = item.display;
  } else if (item.kind === "char") {
    if (["sign", "hasanta", "chandrabindu"].includes(item.charType)) {
      btn.classList.add(`scan-key--${item.charType}`);
    }
    btn.textContent = item.display;
  } else {
    btn.classList.add("scan-key--cmd");
    if (item.role) btn.classList.add(`scan-key--role-${item.role}`);
    if (item.icon) {
      const iconSpan = document.createElement("span");
      iconSpan.className = "scan-key-icon";
      iconSpan.textContent = item.icon;
      btn.appendChild(iconSpan);
    }
    const labelSpan = document.createElement("span");
    labelSpan.textContent = item.display;
    btn.appendChild(labelSpan);
  }
  return btn;
}

function renderGrid(container, rows, { isWrite = false, isOverlay = false } = {}) {
  container.innerHTML = "";
  const rowEls = [];
  const cellEls = [];

  rows.forEach((row, rIdx) => {
    const rowEl = document.createElement("div");
    rowEl.className = isOverlay ? "overlay-scan-row" : "scan-row";

    if (isWrite && rIdx === 0) {
      rowEl.classList.add("scan-row--suggestion");
      if (row.length === 0) {
        rowEl.classList.add("is-empty-placeholder");
        rowEl.textContent = "এই অংশের জন্য শব্দ পরামর্শ নেই — বর্ণ বেছে টাইপ করুন";
      }
    } else if (isWrite && rIdx === rows.length - 1) {
      rowEl.classList.add("scan-row--recovery");
    }

    const rowCells = [];
    row.forEach((item, cIdx) => {
      const btn = createKeyButton(item);
      // Caregiver click support (does not steal focus)
      btn.addEventListener("click", () => {
        if (!caregiverMode) return;
        handleSelectItem(item, { row: rIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
      });
      rowEl.appendChild(btn);
      rowCells.push(btn);
    });

    container.appendChild(rowEl);
    rowEls.push(rowEl);
    cellEls.push(rowCells);
  });

  return { rowEls, cellEls };
}

function createScannerUI(getDomGrid, stateTextEl = null) {
  let activeRow = -1;
  let activeCell = null;

  const clearHighlights = () => {
    const { rowEls, cellEls } = getDomGrid();
    rowEls.forEach((el) => el.classList.remove("scan-row-active"));
    cellEls.forEach((r) => r.forEach((c) => c.classList.remove("scan-cell-active")));
    activeRow = -1;
    activeCell = null;
  };

  return {
    showRow(r) {
      clearHighlights();
      dom.bannerPaused.classList.add("is-hidden");
      dom.bannerAsleep.classList.add("is-hidden");
      const { rowEls } = getDomGrid();
      if (rowEls[r]) {
        rowEls[r].classList.add("scan-row-active");
        activeRow = r;
      }
      if (stateTextEl) {
        stateTextEl.textContent = `অবস্থা: সারি ${r} স্ক্যান হচ্ছে (সুইচ চাপলে এই সারি বাছাই হবে)`;
      }
    },
    showCell(r, c) {
      clearHighlights();
      dom.bannerPaused.classList.add("is-hidden");
      dom.bannerAsleep.classList.add("is-hidden");
      const { rowEls, cellEls } = getDomGrid();
      if (rowEls[r]) rowEls[r].classList.add("scan-row-active");
      const cell = cellEls[r]?.[c];
      if (cell) {
        cell.classList.add("scan-cell-active");
        activeCell = [r, c];
      }
      if (stateTextEl) {
        stateTextEl.textContent = `অবস্থা: সারি ${r}-এর কলাম ${c + 1} (সুইচ চাপলে বাছাই হবে)`;
      }
    },
    flash(r, c) {
      clearTimeout(flashTimer);
      const { cellEls } = getDomGrid();
      const cell = cellEls[r]?.[c];
      if (!cell) return;
      cell.classList.add("scan-cell-flash");
      flashTimer = setTimeout(() => {
        cell.classList.remove("scan-cell-flash");
      }, 340);
    },
    showPaused() {
      clearHighlights();
      dom.bannerAsleep.classList.add("is-hidden");
      if (!caregiverMode) {
        dom.bannerPaused.classList.remove("is-hidden");
      }
      if (stateTextEl) stateTextEl.textContent = "অবস্থা: বিরতি (Paused)";
    },
    showAsleep() {
      clearHighlights();
      dom.bannerPaused.classList.add("is-hidden");
      if (!caregiverMode) {
        dom.bannerAsleep.classList.remove("is-hidden");
      }
      if (stateTextEl) stateTextEl.textContent = "অবস্থা: বিশ্রাম (Asleep — সুইচ চাপুন)";
    },
    clear() {
      clearHighlights();
    },
  };
}

let writeGrid = { rowEls: [], cellEls: [] };
let overlayGrid = { rowEls: [], cellEls: [] };

function renderSuggestionRowDOM(suggestions) {
  const rowEl = writeGrid.rowEls[0];
  if (!rowEl) return;
  const rows = buildWriteRows({ page: writePage, suggestions });
  const sugRow = rows[0];
  rowEl.innerHTML = "";
  rowEl.classList.remove("is-empty-placeholder", "scan-row-active");

  if (sugRow.length === 0) {
    rowEl.classList.add("is-empty-placeholder");
    rowEl.textContent = "এই অংশের জন্য শব্দ পরামর্শ নেই — বর্ণ বেছে টাইপ করুন";
    writeGrid.cellEls[0] = [];
    return;
  }

  const rowCells = [];
  sugRow.forEach((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => {
      if (!caregiverMode) return;
      handleSelectItem(item, { row: 0, col: cIdx, selectionId: null, fromCaregiverClick: true });
    });
    rowEl.appendChild(btn);
    rowCells.push(btn);
  });
  writeGrid.cellEls[0] = rowCells;
}

function refreshSuggestions({ immediateRow0 = false } = {}) {
  currentSuggestions = suggestLocal(
    editor.getPrefix(),
    editor.getPrevWord(),
    lexicon.words,
    lexicon.bigram,
    5
  );
  const nextRows = buildWriteRows({ page: writePage, suggestions: currentSuggestions });
  writeScanner.setRows(nextRows);
  if (immediateRow0) {
    renderSuggestionRowDOM(currentSuggestions);
    pendingRow0Render = false;
  } else {
    pendingRow0Render = true;
  }
}

function rebuildWriteKeyboard({ restart = false } = {}) {
  const rows = buildWriteRows({ page: writePage, suggestions: currentSuggestions });
  dom.kbdPageLabel.textContent =
    writePage === 2
      ? "বাংলা কিবোর্ড — পেজ ২ (অতিরিক্ত বর্ণ ও যুক্তাক্ষর)"
      : "বাংলা কিবোর্ড — পেজ ১ (সর্বাধিক ব্যবহৃত বর্ণ)";
  writeGrid = renderGrid(dom.keyboardRows, rows, { isWrite: true });
  writeScanner.setRows(rows);
  pendingGridRebuild = false;
  pendingRow0Render = false;
  if (restart && !caregiverMode && currentTab === "write" && !activeOverlay) {
    writeScanner.start();
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function handleExportPdf() {
  if (editor.isEmpty()) {
    showFeedback("PDF ডাউনলোড করার আগে কিছু বাংলা লেখা টাইপ করুন।", true);
    return;
  }
  try {
    const blob = await buildPdfBlob({
      runs: editor.getRuns(),
      fontFamily: settings.editorFont,
      fontSizePx: settings.editorFontSize,
    });
    const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    downloadBlob(blob, `sahay-note-${stamp}.pdf`);
    showFeedback("📄 ফরম্যাটসহ PDF ফাইল ডাউনলোড হয়েছে।");
  } catch (err) {
    console.error("PDF export failed:", err);
    showFeedback("PDF তৈরি করতে সমস্যা হয়েছে।", true);
  }
}

function handleExportDocx() {
  if (editor.isEmpty()) {
    showFeedback("Word (.docx) ডাউনলোড করার আগে কিছু বাংলা লেখা টাইপ করুন।", true);
    return;
  }
  try {
    const blob = buildDocxBlob({
      runs: editor.getRuns(),
      fontFamily: settings.editorFont,
      fontSizePx: settings.editorFontSize,
    });
    const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    downloadBlob(blob, `sahay-note-${stamp}.docx`);
    showFeedback("📝 ফরম্যাটসহ Word (.docx) ফাইল ডাউনলোড হয়েছে।");
  } catch (err) {
    console.error("DOCX export failed:", err);
    showFeedback("Word (.docx) তৈরি করতে সমস্যা হয়েছে।", true);
  }
}

function updateFormatOverlaySummary() {
  if (!dom.formatPreviewLine) return;
  const st = editor.getActiveStyle();
  const activeNames = [];
  if (st.bold) activeNames.push("Bold");
  if (st.italic) activeNames.push("Italic");
  if (st.underline) activeNames.push("Underline");
  dom.formatPreviewLine.textContent = activeNames.length
    ? `সক্রিয় ফরম্যাট: ${activeNames.join(" + ")} — পরবর্তী অক্ষর বা "শেষ শব্দে দিন" চাপুন।`
    : "কোনো বিশেষ ফরম্যাট চালু নেই (সাধারণ লেখা)।";
}

function updateAdaptiveOverlaySummary() {
  if (!dom.adaptiveOverlayDesc) return;
  if (adaptive.calibrating) {
    dom.adaptiveOverlayDesc.textContent = `Baseline মাপা চলছে: ${adaptive.calibrationSamples.length}/10 টি নির্বাচন সম্পন্ন হয়েছে।`;
  } else if (settings.baseline) {
    dom.adaptiveOverlayDesc.textContent = `Baseline প্রস্তুত (গড় ${(settings.baseline.baseSelMs / 1000).toFixed(1)} সে., স্থির গতি ${settings.baseline.baseDwellMs} ms)। প্রতি ১০টি নির্বাচনে গতি মানিয়ে নেবে।`;
  } else {
    dom.adaptiveOverlayDesc.textContent =
      "অ্যাডাপটিভ গতি শুরুতে বন্ধ থাকে। আগে স্থির গতিতে ১০টি নির্বাচন করে Baseline মাপুন।";
  }
}

function recordTypingSelectionForAdaptive(kind, meta) {
  if (!meta || meta.fromCaregiverClick) return;
  const res = adaptive.recordSelection({
    selectionId: meta.selectionId,
    durationMs: meta.selectionDurationMs,
    row: meta.row,
    col: meta.col,
    dwellMs: meta.dwellMs,
    kind,
  });
  if (res?.event === "calibration_progress") {
    updateAdaptiveStatusLabel();
    showFeedback(`⏱ Baseline মাপা হচ্ছে: ${res.count}/10`);
  }
}

function handleSelectItem(item, meta) {
  updateLogCount();

  if (item.kind === "char") {
    const res = editor.insertChar(item.output, item.charType, meta.selectionId);
    if (!res.ok) {
      showFeedback(res.reasonBn, true);
    } else {
      renderEditor();
      refreshSuggestions({ immediateRow0: true });
      recordTypingSelectionForAdaptive("char", meta);
    }
    return "continue";
  }

  if (item.kind === "suggestion") {
    editor.acceptSuggestion(item.word, meta.selectionId);
    renderEditor();
    refreshSuggestions({ immediateRow0: true });
    recordTypingSelectionForAdaptive("suggestion", meta);
    return "continue";
  }

  // Command handling
  switch (item.cmd) {
    case "space":
      editor.insertSpace(meta.selectionId);
      renderEditor();
      refreshSuggestions({ immediateRow0: true });
      recordTypingSelectionForAdaptive("space", meta);
      return "continue";

    case "backspace":
      editor.backspace();
      renderEditor();
      refreshSuggestions({ immediateRow0: true });
      return "continue";

    case "undo": {
      const res = editor.undo();
      if (!res.ok) {
        showFeedback("পূর্বাবস্থায় ফেরার মতো কিছু নেই।", false);
      } else {
        renderEditor();
        refreshSuggestions({ immediateRow0: true });
        showFeedback("আগের অবস্থায় ফিরে এসেছে (Undo)।");
      }
      return "continue";
    }

    case "page2":
      writePage = 2;
      if (meta.fromCaregiverClick) {
        rebuildWriteKeyboard({ restart: false });
      } else {
        pendingGridRebuild = true;
        writeScanner.setRows(buildWriteRows({ page: writePage, suggestions: currentSuggestions }));
      }
      return "continue";

    case "page1":
      writePage = 1;
      if (meta.fromCaregiverClick) {
        rebuildWriteKeyboard({ restart: false });
      } else {
        pendingGridRebuild = true;
        writeScanner.setRows(buildWriteRows({ page: writePage, suggestions: currentSuggestions }));
      }
      return "continue";

    case "speak": {
      const text = editor.getPlainText();
      const res = tts.speak(text);
      if (!res.ok) {
        showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
      } else {
        showFeedback(`🔊 বলা হচ্ছে: "${text.trim()}"`);
      }
      return "continue";
    }

    case "format_menu":
      openOverlay("format");
      return "stop";

    case "adaptive_menu":
      openOverlay("adaptive");
      return "stop";

    case "toggle_bold":
    case "toggle_italic":
    case "toggle_underline": {
      const prop = item.cmd.replace("toggle_", "");
      editor.toggleStyle(prop);
      renderEditor();
      updateFormatOverlaySummary();
      const rows = buildFormatMenuRows(editor.getActiveStyle());
      if (meta.fromCaregiverClick) {
        overlayGrid = renderGrid(dom.formatRows, rows, { isOverlay: true });
        overlayScanner?.setRows(rows);
      } else {
        pendingOverlayRows = { kind: "format", rows };
        overlayScanner?.setRows(rows);
      }
      return "continue";
    }

    case "apply_last_word": {
      const applied = editor.applyStyleToLastWord();
      if (!applied) {
        showFeedback("শেষ শব্দ পাওয়া যায়নি — আগে একটি শব্দ লিখুন।", true);
      } else {
        renderEditor();
        showFeedback("শেষ শব্দে বর্তমান ফরম্যাট প্রয়োগ করা হয়েছে।");
      }
      return "continue";
    }

    case "clear_format": {
      editor.clearActiveStyle();
      renderEditor();
      updateFormatOverlaySummary();
      const rows = buildFormatMenuRows(editor.getActiveStyle());
      if (meta.fromCaregiverClick) {
        overlayGrid = renderGrid(dom.formatRows, rows, { isOverlay: true });
        overlayScanner?.setRows(rows);
      } else {
        pendingOverlayRows = { kind: "format", rows };
        overlayScanner?.setRows(rows);
      }
      showFeedback("নতুন লেখার ফরম্যাট সাধারণ করা হয়েছে।");
      return "continue";
    }

    case "export_pdf":
      handleExportPdf();
      return "continue";

    case "export_docx":
      handleExportDocx();
      return "continue";

    case "start_baseline":
      adaptive.startCalibration();
      settings = saveSettings({ ...settings, adaptiveEnabled: false });
      updateAdaptiveStatusLabel();
      closeOverlay({ resumeWrite: true });
      showFeedback("⏱ Baseline মাপা শুরু হয়েছে — স্থির গতিতে ১০টি অক্ষর বা শব্দ নির্বাচন করুন।");
      return "navigate";

    case "toggle_adaptive": {
      if (!settings.baseline) {
        showFeedback("আগে Baseline মাপুন (১০টি নির্বাচন), তারপর অ্যাডাপটিভ গতি চালু হবে।", true);
        return "continue";
      }
      const nextOn = adaptive.setEnabled(!adaptive.enabled);
      settings = saveSettings({ ...settings, adaptiveEnabled: nextOn });
      applyVisualSettings(settings);
      updateAdaptiveOverlaySummary();
      const rows = buildAdaptiveMenuRows({
        hasBaseline: Boolean(settings.baseline),
        enabled: adaptive.enabled,
        calibrating: adaptive.calibrating,
      });
      if (meta.fromCaregiverClick) {
        overlayGrid = renderGrid(dom.adaptiveRows, rows, { isOverlay: true });
        overlayScanner?.setRows(rows);
      } else {
        pendingOverlayRows = { kind: "adaptive", rows };
        overlayScanner?.setRows(rows);
      }
      showFeedback(nextOn ? "⚡ অ্যাডাপটিভ গতি চালু হয়েছে।" : "অ্যাডাপটিভ গতি বন্ধ করা হয়েছে।");
      return "continue";
    }

    case "reset_dwell": {
      const prevDwell = writeScanner.dwell;
      writeScanner.setDwell(1000);
      settings = saveSettings({ ...settings, dwellMs: 1000 });
      logger.log("dwell_changed", { dwellMs: 1000, note: `manual_reset_from=${prevDwell}` });
      applyVisualSettings(settings);
      updateLogCount();
      showFeedback("স্ক্যান গতি ১.০ সেকেন্ডে (1000 ms) রিসেট হয়েছে।");
      return "continue";
    }

    case "menu":
      openOverlay("menu");
      return "stop";

    case "close_menu":
    case "close_overlay":
      closeOverlay({ resumeWrite: true });
      return "navigate";

    case "clear_prompt":
      if (editor.isEmpty()) {
        showFeedback("লেখার ঘর ইতিমধ্যে খালি আছে।");
        return "continue";
      }
      openOverlay("confirm");
      return "stop";

    case "cancel_clear":
      closeOverlay({ resumeWrite: true });
      return "navigate";

    case "confirm_clear":
      editor.clearAll();
      renderEditor();
      refreshSuggestions({ immediateRow0: true });
      closeOverlay({ resumeWrite: true });
      showFeedback("সব লেখা মুছে ফেলা হয়েছে (প্রয়োজনে 'বাতিল' দিয়ে ফেরানো যাবে)।");
      return "navigate";

    case "pause":
      return "pause";

    case "navigate":
      closeOverlay({ resumeWrite: false });
      switchTab(item.target || "write");
      return "navigate";

    default:
      return "continue";
  }
}

const writeScanner = new Scanner({
  rows: [],
  ui: createScannerUI(() => writeGrid, dom.scanStateLabel),
  onSelect: handleSelectItem,
  onBeforeStart: () => {
    if (pendingGridRebuild) {
      rebuildWriteKeyboard({ restart: false });
    } else if (pendingRow0Render) {
      renderSuggestionRowDOM(currentSuggestions);
      pendingRow0Render = false;
    }
  },
  dwell: settings.dwellMs,
  settleMs: 350,
  logger,
});

function openOverlay(kind) {
  activeOverlay = kind;
  pendingOverlayRows = null;
  writeScanner.stop();
  dom.bannerPaused.classList.add("is-hidden");
  dom.bannerAsleep.classList.add("is-hidden");

  if (overlayScanner) {
    overlayScanner.destroy();
    overlayScanner = null;
  }

  let rows;
  let container;
  let backdrop;

  if (kind === "menu") {
    rows = buildMenuRows();
    container = dom.menuRows;
    backdrop = dom.overlayMenu;
  } else if (kind === "confirm") {
    rows = buildClearConfirmRows();
    container = dom.confirmRows;
    backdrop = dom.overlayConfirm;
  } else if (kind === "format") {
    updateFormatOverlaySummary();
    rows = buildFormatMenuRows(editor.getActiveStyle());
    container = dom.formatRows;
    backdrop = dom.overlayFormat;
  } else {
    updateAdaptiveOverlaySummary();
    rows = buildAdaptiveMenuRows({
      hasBaseline: Boolean(settings.baseline),
      enabled: adaptive.enabled,
      calibrating: adaptive.calibrating,
    });
    container = dom.adaptiveRows;
    backdrop = dom.overlayAdaptive;
  }

  backdrop.classList.remove("is-hidden");
  overlayGrid = renderGrid(container, rows, { isOverlay: true });

  overlayScanner = new Scanner({
    rows,
    ui: createScannerUI(() => overlayGrid),
    onSelect: handleSelectItem,
    onBeforeStart: () => {
      if (pendingOverlayRows) {
        const targetContainer =
          pendingOverlayRows.kind === "format" ? dom.formatRows : dom.adaptiveRows;
        overlayGrid = renderGrid(targetContainer, pendingOverlayRows.rows, { isOverlay: true });
        pendingOverlayRows = null;
      }
    },
    dwell: settings.dwellMs,
    settleMs: 250,
    logger,
  });

  if (!caregiverMode) {
    overlayScanner.start();
  }
}

function closeOverlay({ resumeWrite = true } = {}) {
  if (overlayScanner) {
    overlayScanner.destroy();
    overlayScanner = null;
  }
  pendingOverlayRows = null;
  dom.overlayMenu.classList.add("is-hidden");
  dom.overlayConfirm.classList.add("is-hidden");
  dom.overlayFormat.classList.add("is-hidden");
  dom.overlayAdaptive.classList.add("is-hidden");
  activeOverlay = null;

  if (resumeWrite && currentTab === "write" && !caregiverMode) {
    writeScanner.start();
  } else if (currentTab !== "write" && placeholderScanner && !caregiverMode) {
    placeholderScanner.start();
  }
}

function switchTab(tabId) {
  currentTab = tabId;
  dom.tabs.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.tab === tabId);
  });
  Object.entries(dom.views).forEach(([id, el]) => {
    el.classList.toggle("is-active", id === tabId);
  });

  if (placeholderScanner) {
    placeholderScanner.destroy();
    placeholderScanner = null;
  }

  if (tabId === "write" && !caregiverMode && !activeOverlay) {
    writeScanner.start();
  } else {
    writeScanner.stop();
    dom.bannerPaused.classList.add("is-hidden");
    dom.bannerAsleep.classList.add("is-hidden");
    if (tabId !== "write") {
      const viewEl = dom.views[tabId];
      const backBtn = viewEl?.querySelector(".js-back-to-write");
      if (backBtn) {
        placeholderGrid = { rowEls: [backBtn.parentElement], cellEls: [[backBtn]] };
        const phRows = [[{ kind: "cmd", cmd: "navigate", target: "write", display: "লিখুন পাতায় ফিরুন" }]];
        placeholderScanner = new Scanner({
          rows: phRows,
          ui: createScannerUI(() => placeholderGrid),
          onSelect: handleSelectItem,
          dwell: settings.dwellMs,
          settleMs: 0,
          logger,
        });
        if (!caregiverMode) placeholderScanner.start();
      }
    }
  }
}

function setCaregiverMode(enabled) {
  caregiverMode = Boolean(enabled);
  document.body.dataset.mode = caregiverMode ? "caregiver" : "switch";
  dom.btnCaregiverToggle.classList.toggle("is-caregiver-on", caregiverMode);
  dom.btnCaregiverToggle.textContent = caregiverMode
    ? "পরিচর্যাকারী মোড: চালু"
    : "পরিচর্যাকারী মোড: বন্ধ";
  dom.bannerCaregiver.classList.toggle("is-hidden", !caregiverMode);

  if (caregiverMode) {
    writeScanner.pause();
    overlayScanner?.pause();
    placeholderScanner?.pause();
    dom.bannerPaused.classList.add("is-hidden");
    dom.bannerAsleep.classList.add("is-hidden");
  } else {
    if (activeOverlay && overlayScanner) {
      overlayScanner.start();
    } else if (currentTab === "write") {
      writeScanner.start();
    } else if (placeholderScanner) {
      placeholderScanner.start();
    }
  }
}

function getActiveScanner() {
  if (activeOverlay && overlayScanner) return overlayScanner;
  if (currentTab === "write") return writeScanner;
  if (placeholderScanner) return placeholderScanner;
  return null;
}

// Global USB HID keyboard listener (Section 6.5)
window.addEventListener("keydown", (e) => {
  const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
  if (inField) return;
  if (document.body.dataset.mode === "caregiver") return;

  if (e.code === "Space") {
    e.preventDefault(); // Always prevent page scroll, even on key repeat
    if (e.repeat) return;
    const sc = getActiveScanner();
    if (sc) {
      sc.onSwitch();
      updateLogCount();
    }
  } else if (e.code === "Backspace") {
    e.preventDefault();
    if (e.repeat) return;
    editor.backspace();
    renderEditor();
    refreshSuggestions({ immediateRow0: false });
    updateLogCount();
  }
});

// Focus & visibility safety (Section 6.5)
window.addEventListener("blur", () => {
  if (caregiverMode) return;
  getActiveScanner()?.pause("window_blur");
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && !caregiverMode) {
    getActiveScanner()?.pause("tab_hidden");
  }
});

window.addEventListener("focus", () => {
  if (caregiverMode) return;
  const sc = getActiveScanner();
  if (sc && sc.paused) {
    sc.ui.showPaused("focus_returned");
  }
});

// Pointer UI events (for caregiver / testing)
dom.tabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    closeOverlay({ resumeWrite: false });
    switchTab(btn.dataset.tab);
  });
});

document.querySelectorAll(".js-back-to-write").forEach((btn) => {
  btn.addEventListener("click", () => switchTab("write"));
});

dom.btnCaregiverToggle.addEventListener("click", () => {
  setCaregiverMode(!caregiverMode);
  dom.btnCaregiverToggle.blur();
});

dom.btnExitCaregiver.addEventListener("click", () => {
  setCaregiverMode(false);
  dom.btnExitCaregiver.blur();
});

dom.btnResumeBanner.addEventListener("click", () => {
  getActiveScanner()?.resume();
  dom.btnResumeBanner.blur();
});

dom.btnWakeBanner.addEventListener("click", () => {
  getActiveScanner()?.start();
  dom.btnWakeBanner.blur();
});

dom.btnSimSwitch.addEventListener("click", () => {
  if (caregiverMode) {
    showFeedback("পরিচর্যাকারী মোড চালু আছে — সুইচ চালাতে এক-সুইচ মোডে ফিরুন।", true);
    return;
  }
  getActiveScanner()?.onSwitch();
  updateLogCount();
  dom.btnSimSwitch.blur();
});

dom.pillBold.addEventListener("click", () => {
  editor.toggleStyle("bold");
  renderEditor();
  dom.pillBold.blur();
});

dom.pillItalic.addEventListener("click", () => {
  editor.toggleStyle("italic");
  renderEditor();
  dom.pillItalic.blur();
});

dom.pillUnderline.addEventListener("click", () => {
  editor.toggleStyle("underline");
  renderEditor();
  dom.pillUnderline.blur();
});

dom.btnApplyLastWord.addEventListener("click", () => {
  if (!editor.applyStyleToLastWord()) {
    showFeedback("শেষ শব্দ পাওয়া যায়নি — আগে একটি শব্দ লিখুন।", true);
  } else {
    renderEditor();
    showFeedback("শেষ শব্দে বর্তমান ফরম্যাট প্রয়োগ করা হয়েছে।");
  }
  dom.btnApplyLastWord.blur();
});

dom.btnExportPdf.addEventListener("click", () => {
  handleExportPdf();
  dom.btnExportPdf.blur();
});

dom.btnExportDocx.addEventListener("click", () => {
  handleExportDocx();
  dom.btnExportDocx.blur();
});

dom.statusAdaptive.addEventListener("click", () => {
  openOverlay("adaptive");
  dom.statusAdaptive.blur();
});

dom.btnExportCsv.addEventListener("click", () => {
  const csv = logger.toCSV();
  downloadBlob(
    new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    `sahay-log-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.csv`
  );
  showFeedback(`CSV লগ ডাউনলোড হয়েছে (${logger.getEvents().length} টি ইভেন্ট)।`);
  dom.btnExportCsv.blur();
});

// Boot Phase 2 (load offline lexicon before starting scanner)
async function initApp() {
  applyVisualSettings(settings);
  updateTtsStatus(tts.state);
  renderEditor();
  try {
    lexicon = await loadLexicon();
  } catch (err) {
    console.warn("Offline lexicon fallback:", err);
  }
  currentSuggestions = suggestLocal(
    editor.getPrefix(),
    editor.getPrevWord(),
    lexicon.words,
    lexicon.bigram,
    5
  );
  rebuildWriteKeyboard({ restart: true });
  updateLogCount();
}

initApp();
