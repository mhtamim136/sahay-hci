/**
 * Sahay main application controller (Phase 4).
 * Connects global Space/Backspace listener, focus safety, Write scanner,
 * Phrase Board, Settings (live persistent fonts/sizes/highlights/voice),
 * Help, scannable overlays, Editor, Predictor, TTS, Adaptive Speed, PDF/DOCX, and Logger.
 */

import {
  loadSettings,
  saveSettings,
  cycleOption,
  computePatientStepDwell,
  GEMINI_CONSENT_VERSION,
  FONT_OPTIONS,
  HIGHLIGHT_THEMES,
  APP_THEMES,
} from "./storage.js";
import {
  buildWriteRows,
  buildMenuRows,
  buildClearConfirmRows,
  buildFormatMenuRows,
  buildAdaptiveMenuRows,
  buildPhraseBoardRows,
  buildSettingsRows,
  SETTINGS_ROW_GROUPS,
  SETTINGS_PRESETS,
  buildHelpRows,
  buildPracticeRows,
} from "./layout.js";
import { createSvgIcon } from "./icons.js";
import {
  COVERAGE_20_SENTENCES,
  predictKlmSentence,
  predictSmartWriteKlmSentence,
  computeTrialMetrics,
  verifySentenceCoverage,
} from "./evaluation.js";
import { normalizeBangla, toBnDigits } from "./bangla.js";
import {
  loadPhrases,
  savePhrases,
  resetDefaultPhrases,
  addPhraseToCategory,
  updatePhraseInCategory,
  deletePhraseFromCategory,
} from "./phrases.js";
import { Editor } from "./editor.js";
import { Logger } from "./logger.js";
import { Scanner } from "./scanner.js";
import { loadLexicon, suggestLocal, mergeSuggestions } from "./predictor.js";
import {
  loadPersonalModel,
  savePersonalModel,
  loadPendingDelta,
  savePendingDelta,
  recordWordSequence,
  mergeNgramModels,
  hasAnyTrainingData,
  getPersonalBigramCount,
  sanitizeWord,
} from "./personal_model.js";
import {
  preloadFirebase,
  checkRedirectLoginResult,
  subscribeAuthIfHinted,
  signInWithGoogle,
  signOutAccount,
  pullUserCloudData,
  pushUserSettings,
  pushUserPhrases,
  flushNgramDeltas,
  formatFirebaseErrorBn,
} from "./firebase_sync.js";
import { BanglaTTS, formatShortVoiceLabel } from "./tts.js";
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
let tabScanner = null;
let tabGrid = { rowEls: [], cellEls: [] };
let feedbackTimer = null;
let flashTimer = null;

let lexicon = { words: [], bigram: {} };
let currentSuggestions = [];
let writeSugPage = 0;
let pendingGridRebuild = false;
let pendingRow0Render = false;
let pendingOverlayRows = null;
let pendingTabRebuild = false;
let lastWriteSig = "";
let lastPracticeSig = "";

let phraseCategories = [];
let activePhraseCatId = "needs";
let switchTestCount = 0;

// Per-user sequence learning (Guest + Signed-in), Cloud Sync & Gemini AI state
let personalModel = loadPersonalModel();
let pendingNgramDelta = loadPendingDelta();
let currentUser = null;
let cloudSyncTimer = null;
let settingsSyncTimer = null;
let phrasesSyncTimer = null;
let geminiAbortController = null;
let geminiActiveForContext = false;
const geminiCache = new Map(); // key -> { ts, suggestions }
const GEMINI_CACHE_TTL_MS = 10 * 60 * 1000;
const GEMINI_CLIENT_TIMEOUT_MS = 3500;
let lastWriteWordPrev = "";
let lastUserScrollAt = 0;

// Practice / Evaluation state
let practiceMode = "frequency_prediction"; // "plain_alpha" | "frequency_only" | "frequency_prediction"
let practiceSentenceIdx = 0;
let practicePage = 1;
let practiceSuggestions = [];
let practiceTrial = {
  startedAt: null,
  selectedItems: 0,
  physicalPresses: 0,
  usedMouse: false,
  correctedErrors: 0,
  undoneIds: new Set(),
  completed: false,
};
let pendingFeedbackUndo = null;
let lastDeletedPhraseBackup = null;
let suppressScanScroll = false;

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
  btnExportCsvToolbar: document.getElementById("btn-export-csv-toolbar"),
  kbdPageLabel: document.getElementById("kbd-page-label"),
  scanStateLabel: document.getElementById("scan-state-label"),
  v2StatusDot: document.getElementById("v2-status-dot"),
  keyboardRows: document.getElementById("keyboard-rows"),
  bannerPaused: document.getElementById("banner-paused"),
  bannerAsleep: document.getElementById("banner-asleep"),
  bannerCaregiver: document.getElementById("banner-caregiver"),
  bannerFeedback: document.getElementById("banner-feedback"),
  feedbackIcon: document.getElementById("feedback-icon"),
  feedbackText: document.getElementById("feedback-text"),
  btnFeedbackUndo: document.getElementById("btn-feedback-undo"),
  statusDwell: document.getElementById("status-dwell"),
  statusSwitchLabel: document.getElementById("status-switch-label"),
  statusTts: document.getElementById("status-tts"),
  statusAdaptive: document.getElementById("status-adaptive"),
  logCount: document.getElementById("log-count"),
  btnFullscreen: document.getElementById("btn-fullscreen"),
  btnFullscreenSettings: document.getElementById("btn-fullscreen-settings"),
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
  // Phrases DOM
  phraseSpeakStatus: document.getElementById("phrase-speak-status"),
  phraseCatCol: document.getElementById("phrase-cat-col"),
  phraseTilesCol: document.getElementById("phrase-tiles-col"),
  phraseNavRow: document.getElementById("phrase-nav-row"),
  caregiverPhraseBox: document.getElementById("caregiver-phrase-box"),
  inputNewPhrase: document.getElementById("input-new-phrase"),
  btnAddPhrase: document.getElementById("btn-add-phrase"),
  btnResetPhrases: document.getElementById("btn-reset-phrases"),
  caregiverPhraseList: document.getElementById("caregiver-phrase-list"),
  // Settings DOM
  switchTestBadge: document.getElementById("switch-test-badge"),
  lblKbdFontMeta: document.getElementById("lbl-kbd-font-meta"),
  lblEditorFontMeta: document.getElementById("lbl-editor-font-meta"),
  setAppTheme: document.getElementById("set-app-theme"),
  setWriteLayout: document.getElementById("set-write-layout"),
  setBoardMode: document.getElementById("set-board-mode"),
  setSoundFeedback: document.getElementById("set-sound-feedback"),
  setAutoSpeak: document.getElementById("set-auto-speak"),
  setKbdFont: document.getElementById("set-kbd-font"),
  setKbdSize: document.getElementById("set-kbd-size"),
  valKbdSize: document.getElementById("val-kbd-size"),
  setEditorFont: document.getElementById("set-editor-font"),
  setEditorSize: document.getElementById("set-editor-size"),
  valEditorSize: document.getElementById("val-editor-size"),
  setDwell: document.getElementById("set-dwell"),
  valDwell: document.getElementById("val-dwell"),
  setMinDwell: document.getElementById("set-min-dwell"),
  valMinDwell: document.getElementById("val-min-dwell"),
  setMaxDwell: document.getElementById("set-max-dwell"),
  valMaxDwell: document.getElementById("val-max-dwell"),
  setHlTheme: document.getElementById("set-hl-theme"),
  setHlSize: document.getElementById("set-hl-size"),
  setSessionLabel: document.getElementById("set-session-label"),
  setVoice: document.getElementById("set-voice"),
  setGeminiEnabled: document.getElementById("set-gemini-enabled"),
  settingsScanRows: document.getElementById("settings-scan-rows"),
  cgTabs: [...document.querySelectorAll(".cg-tab")],
  cgPanels: [...document.querySelectorAll(".cg-tab-panel")],
  btnCgAdaptive: document.getElementById("btn-cg-adaptive"),
  btnCgTestSwitch: document.getElementById("btn-cg-test-switch"),
  btnCgTestVoice: document.getElementById("btn-cg-test-voice"),
  btnReplayGuide: document.getElementById("btn-replay-guide"),
  overlayWelcomeGuide: document.getElementById("overlay-welcome-guide"),
  btnGuideStart: document.getElementById("btn-guide-start"),
  btnGuideSkip: document.getElementById("btn-guide-skip"),
  // Account & AI DOM
  btnAuthHeader: document.getElementById("btn-auth-header"),
  accountStatusTitle: document.getElementById("account-status-title"),
  accountStatusDesc: document.getElementById("account-status-desc"),
  personalModelBadge: document.getElementById("personal-model-badge"),
  btnGoogleLogin: document.getElementById("btn-google-login"),
  btnCloudSync: document.getElementById("btn-cloud-sync"),
  btnGoogleLogout: document.getElementById("btn-google-logout"),
  aiStatusBadge: document.getElementById("ai-status-badge"),
  // Help DOM
  helpScanRows: document.getElementById("help-scan-rows"),
  // Practice DOM
  practiceModeSelect: document.getElementById("practice-mode-select"),
  practiceSentenceSelect: document.getElementById("practice-sentence-select"),
  btnPracticeReset: document.getElementById("btn-practice-reset"),
  btnRunCoverage: document.getElementById("btn-run-coverage"),
  practiceSentIdx: document.getElementById("practice-sent-idx"),
  practiceTargetText: document.getElementById("practice-target-text"),
  practiceTypedText: document.getElementById("practice-typed-text"),
  practiceMetricsBar: document.getElementById("practice-metrics-bar"),
  practiceResultBanner: document.getElementById("practice-result-banner"),
  practiceResultText: document.getElementById("practice-result-text"),
  practiceKeyboardRows: document.getElementById("practice-keyboard-rows"),
};

function setInlineIconLabel(el, iconName, text, size = 14) {
  if (!el) return;
  el.textContent = "";
  const svg = createSvgIcon(iconName, size);
  if (svg) el.appendChild(svg);
  const span = document.createElement("span");
  span.textContent = text;
  el.appendChild(span);
}

function updateTtsStatus(state) {
  if (!dom.statusTts) return;
  const info = tts.getStatusSummary();
  if (state === "speaking") {
    dom.statusTts.classList.add("inline-icon-text");
    setInlineIconLabel(dom.statusTts, "volume", "কথা বলছে…", 13);
    dom.statusTts.title = info.voiceName || "";
  } else if (info.hasBanglaVoice) {
    dom.statusTts.classList.remove("inline-icon-text");
    dom.statusTts.textContent = `ভয়েস: ${info.shortVoiceName || info.voiceName}`;
    dom.statusTts.title = info.voiceName;
  } else if (state === "loading") {
    dom.statusTts.classList.remove("inline-icon-text");
    dom.statusTts.textContent = "ভয়েস: খুঁজছে…";
    dom.statusTts.title = "";
  } else {
    dom.statusTts.classList.remove("inline-icon-text");
    dom.statusTts.textContent = "ভয়েস: পাওয়া যায়নি";
    dom.statusTts.title = "";
  }
}

const tts = new BanglaTTS({
  preferredVoiceURI: settings.voiceURI,
  onStateChange: (state, meta) => {
    updateTtsStatus(state);
    populateVoiceSelect();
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
      `বেসলাইন সম্পন্ন! মধ্যক সময় ${toBnDigits((baseline.baseSelMs / 1000).toFixed(1))} সে. — এখন স্বয়ংক্রিয় গতি চালু করতে পারবেন।`,
      false,
      { icon: "check" }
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
        ? `আপনার দক্ষতা বেড়েছে — স্ক্যান গতি এখন ${toBnDigits((newDwell / 1000).toFixed(2))} সে. (${toBnDigits(newDwell)} ms)`
        : `ভুল এড়াতে স্ক্যান গতি সহজ করা হয়েছে: ${toBnDigits((newDwell / 1000).toFixed(2))} সে. (${toBnDigits(newDwell)} ms)`;
    showFeedback(msg, false, { icon: newDwell < oldDwell ? "zap" : "clock" });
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

const practiceEditor = new Editor({
  onSelectionUndone: (ids, via) => {
    let added = 0;
    for (const id of ids) {
      if (id != null && !practiceTrial.undoneIds.has(id)) {
        practiceTrial.undoneIds.add(id);
        added++;
      }
    }
    if (ids.length === 0 || added > 0) {
      practiceTrial.correctedErrors += Math.max(added, ids.length === 0 ? 1 : 0);
    }
    logger.markSelectionUndone(ids);
    logger.log("undo", {
      dwellMs: tabScanner?.dwell ?? settings.dwellMs,
      note: `practice_via=${via};ids=${ids.join(",")}`,
    });
    updateLogCount();
  },
});

let audioCtx = null;
function playSwitchSound(accepted = true) {
  if (!settings.soundFeedback) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.value = accepted ? 1420 : 420;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;
    osc.start(now);
    osc.stop(now + (accepted ? 0.032 : 0.055));
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function playAlertChime(repeats = 1) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    const cycles = Math.max(1, Number(repeats) || 1);
    for (let r = 0; r < cycles; r++) {
      const cycleStart = now + r * 0.62;
      [784, 988, 784].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const start = cycleStart + idx * 0.14;
        gain.gain.setValueAtTime(0.16, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + 0.13);
      });
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function maybeSpeakCompletedWord(word) {
  if (!settings.autoSpeakWord) return;
  const clean = normalizeBangla(word || "").trim();
  if (!clean) return;
  tts.speak(clean);
}

function applyVisualSettings(s) {
  const root = document.documentElement;
  document.body.dataset.theme = s.appTheme || "dark";
  document.body.dataset.hl = s.highlightTheme || "amber";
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

  dom.statusDwell.textContent = `গতি ${toBnDigits((s.dwellMs / 1000).toFixed(1))} সেকেন্ড`;
  dom.statusDwell.title = `স্ক্যান গতি: ${toBnDigits(s.dwellMs)} ms`;
  dom.statusSwitchLabel.textContent = `সেশন লেবেল: ${s.sessionLabel === "foot" ? "পা (সেটিংস)" : "হাত (সেটিংস)"}`;
  updateAdaptiveStatusLabel();
  syncSettingsControls();
}

function updateSettings(patch, { rebuildScanGrid = true } = {}) {
  const layoutChanged =
    (patch.writeLayout && patch.writeLayout !== settings.writeLayout) ||
    (patch.boardMode && patch.boardMode !== settings.boardMode);
  settings = saveSettings({ ...settings, ...patch });
  applyVisualSettings(settings);
  logger.setSessionLabel(settings.sessionLabel);
  tts.setPreferredVoiceURI(settings.voiceURI);
  writeScanner?.setDwell(settings.dwellMs);
  tabScanner?.setDwell(settings.dwellMs);
  scheduleCloudSettingsPush();
  if (layoutChanged) {
    writePage = 1;
    rebuildWriteKeyboard({ restart: false });
  }
  if (rebuildScanGrid && currentTab === "settings" && tabScanner && !pendingTabRebuild) {
    const built = renderPatientSettingsDOM();
    tabGrid = built.grid;
    tabScanner.setRows(built.rows);
    if (!caregiverMode) tabScanner.start();
  } else if (currentTab === "settings") {
    syncPatientSettingsDOM();
  }
}

function populateFontSelects() {
  if (!dom.setKbdFont || !dom.setEditorFont) return;
  [dom.setKbdFont, dom.setEditorFont].forEach((sel) => {
    if (sel.options.length > 0) return;
    FONT_OPTIONS.forEach((f) => {
      const opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = `${f.label} — ${f.desc}`;
      sel.appendChild(opt);
    });
  });
}

function populateVoiceSelect() {
  if (!dom.setVoice) return;
  const info = tts.getStatusSummary();
  dom.setVoice.innerHTML = "";
  if (info.banglaVoices.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "কোনো বাংলা ভয়েস পাওয়া যায়নি";
    dom.setVoice.appendChild(opt);
    return;
  }
  const autoOpt = document.createElement("option");
  autoOpt.value = "";
  autoOpt.textContent = "স্বয়ংক্রিয় (সেরা bn-BD / বাংলা ভয়েস)";
  dom.setVoice.appendChild(autoOpt);

  info.banglaVoices.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v.voiceURI;
    opt.textContent = formatShortVoiceLabel(v);
    opt.title = `${v.name} (${v.lang})`;
    dom.setVoice.appendChild(opt);
  });
  dom.setVoice.value = settings.voiceURI || "";
}

function syncSettingsControls() {
  populateFontSelects();
  if (dom.lblKbdFontMeta) {
    dom.lblKbdFontMeta.textContent = `${settings.kbdFont}, ${toBnDigits(settings.kbdFontSize)}px`;
  }
  if (dom.lblEditorFontMeta) {
    dom.lblEditorFontMeta.textContent = `${settings.editorFont}, ${toBnDigits(settings.editorFontSize)}px`;
  }
  if (dom.setAppTheme) dom.setAppTheme.value = settings.appTheme || "day";
  if (dom.setWriteLayout) dom.setWriteLayout.value = settings.writeLayout || "frequency";
  if (dom.setBoardMode) dom.setBoardMode.value = settings.boardMode || "full";
  if (dom.setSoundFeedback) dom.setSoundFeedback.value = settings.soundFeedback ? "true" : "false";
  if (dom.setAutoSpeak) dom.setAutoSpeak.value = settings.autoSpeakWord ? "true" : "false";
  if (dom.setGeminiEnabled) dom.setGeminiEnabled.value = settings.geminiEnabled ? "true" : "false";
  if (dom.setKbdFont) dom.setKbdFont.value = settings.kbdFont;
  if (dom.setKbdSize) dom.setKbdSize.value = String(settings.kbdFontSize);
  if (dom.valKbdSize) dom.valKbdSize.textContent = toBnDigits(settings.kbdFontSize);
  if (dom.setEditorFont) dom.setEditorFont.value = settings.editorFont;
  if (dom.setEditorSize) dom.setEditorSize.value = String(settings.editorFontSize);
  if (dom.valEditorSize) dom.valEditorSize.textContent = toBnDigits(settings.editorFontSize);
  if (dom.setDwell) dom.setDwell.value = String(settings.dwellMs);
  if (dom.valDwell) dom.valDwell.textContent = toBnDigits(settings.dwellMs);
  if (dom.setMinDwell) dom.setMinDwell.value = String(settings.patientMinDwell ?? 800);
  if (dom.valMinDwell) dom.valMinDwell.textContent = toBnDigits(settings.patientMinDwell ?? 800);
  if (dom.setMaxDwell) dom.setMaxDwell.value = String(settings.patientMaxDwell ?? 2500);
  if (dom.valMaxDwell) dom.valMaxDwell.textContent = toBnDigits(settings.patientMaxDwell ?? 2500);
  updatePersonalModelBadge();
  if (dom.setHlTheme) dom.setHlTheme.value = settings.highlightTheme;
  if (dom.setHlSize) dom.setHlSize.value = settings.highlightSize;
  if (dom.setSessionLabel) dom.setSessionLabel.value = settings.sessionLabel;
  if (dom.setVoice && dom.setVoice.options.length > 0) {
    dom.setVoice.value = settings.voiceURI || "";
  }
}

function updateAdaptiveStatusLabel() {
  if (!dom.statusAdaptive) return;
  if (adaptive.calibrating) {
    dom.statusAdaptive.textContent = `স্বয়ংক্রিয় গতি: বেসলাইন চলছে (${toBnDigits(adaptive.calibrationSamples.length)}/১০)`;
  } else if (adaptive.enabled) {
    dom.statusAdaptive.textContent = `স্বয়ংক্রিয় গতি: চালু (মধ্যক ${toBnDigits((settings.baselineSelMs / 1000).toFixed(1))} সে.)`;
  } else if (settings.baseline) {
    dom.statusAdaptive.textContent = "স্বয়ংক্রিয় গতি: বন্ধ (বেসলাইন প্রস্তুত)";
  } else {
    dom.statusAdaptive.textContent = "স্বয়ংক্রিয় গতি: বন্ধ (বেসলাইন বাকি)";
  }
}

function showFeedback(message, isWarning = false, { onUndo = null, durationMs = 3400, icon = "" } = {}) {
  clearTimeout(feedbackTimer);
  pendingFeedbackUndo = typeof onUndo === "function" ? onUndo : null;
  if (dom.feedbackIcon) {
    dom.feedbackIcon.innerHTML = "";
    const svg = icon ? createSvgIcon(icon, 15) : null;
    if (svg) {
      dom.feedbackIcon.appendChild(svg);
      dom.feedbackIcon.classList.remove("is-hidden");
    } else {
      dom.feedbackIcon.classList.add("is-hidden");
    }
  }
  dom.feedbackText.textContent = message;
  if (dom.btnFeedbackUndo) {
    dom.btnFeedbackUndo.classList.toggle("is-hidden", !pendingFeedbackUndo);
  }
  dom.bannerFeedback.classList.remove("is-hidden", "state-banner--toast", "state-banner--warn");
  dom.bannerFeedback.classList.add(isWarning ? "state-banner--warn" : "state-banner--toast");
  feedbackTimer = setTimeout(() => {
    pendingFeedbackUndo = null;
    dom.btnFeedbackUndo?.classList.add("is-hidden");
    dom.bannerFeedback.classList.add("is-hidden");
  }, durationMs);
}

function updateLogCount() {
  dom.logCount.textContent = toBnDigits(logger.getEvents().length);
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

  const graphemes = editor.getGraphemes().filter((g) => g.segment.trim().length > 0);
  const plain = editor.getPlainText().trim();
  const wordCount = plain ? plain.split(/\s+/).length : 0;
  dom.graphemeCount.textContent = `${toBnDigits(graphemes.length)} বর্ণ · ${toBnDigits(wordCount)} শব্দ`;

  const st = editor.getActiveStyle();
  dom.pillBold.classList.toggle("is-on", st.bold);
  dom.pillItalic.classList.toggle("is-on", st.italic);
  dom.pillUnderline.classList.toggle("is-on", st.underline);
  dom.pillBold.setAttribute("aria-pressed", String(Boolean(st.bold)));
  dom.pillItalic.setAttribute("aria-pressed", String(Boolean(st.italic)));
  dom.pillUnderline.setAttribute("aria-pressed", String(Boolean(st.underline)));
  dom.editorOutput.scrollTop = dom.editorOutput.scrollHeight;
}

function applyDynamicSignPresentation(btn, item, preview) {
  if (!item || item.kind !== "char") return;
  btn.classList.remove("scan-key--sign-ready", "scan-key--sign-disabled", "scan-key--kar-dynamic");
  if (item.isSmartKar) {
    btn.textContent = "";
    const main = document.createElement("span");
    main.className = "kar-main";
    main.textContent = item.display;
    btn.appendChild(main);
    if (item.hint) {
      const sub = document.createElement("span");
      sub.className = "kar-hint";
      sub.textContent = item.hint;
      btn.appendChild(sub);
    }
    btn.classList.add("scan-key--sign-ready", "scan-key--kar-dynamic");
    return;
  }
  if (item.charType === "sign" || item.charType === "hasanta") {
    if (preview.canAttachSign && preview.signBase) {
      btn.textContent = normalizeBangla(preview.signBase + item.output);
      btn.classList.add("scan-key--sign-ready");
    } else {
      // Sample base "ক" avoids confusing Unicode dotted circles (◌) in static Practice grids
      btn.textContent = normalizeBangla("ক" + item.output);
      btn.classList.add("scan-key--sign-disabled");
    }
  } else if (item.charType === "chandrabindu" || item.charType === "post_mark") {
    if (preview.canAttachMark && preview.signBase) {
      btn.textContent = normalizeBangla(preview.signBase + item.output);
      btn.classList.add("scan-key--sign-ready");
    } else {
      btn.textContent = normalizeBangla("ক" + item.output);
      btn.classList.add("scan-key--sign-disabled");
    }
  }
}

function updateDynamicSignKeys(targetGrid, rows, targetEd) {
  if (!targetGrid?.cellEls || !rows) return;
  const preview = targetEd.getSignPreviewState();
  rows.forEach((row, rIdx) => {
    row.forEach((item, cIdx) => {
      const btn = targetGrid.cellEls[rIdx]?.[cIdx];
      if (btn && item.kind === "char") {
        applyDynamicSignPresentation(btn, item, preview);
      }
    });
  });
}

function syncGridCommandLabels(targetGrid, rows) {
  if (!targetGrid?.cellEls || !rows) return;
  rows.forEach((row, rIdx) => {
    row.forEach((item, cIdx) => {
      const btn = targetGrid.cellEls[rIdx]?.[cIdx];
      if (!btn || !item || item.kind !== "cmd") return;
      const iconEl = btn.querySelector(".scan-key-icon");
      if (iconEl && item.icon !== undefined) {
        iconEl.innerHTML = "";
        const svg = createSvgIcon(item.icon, 16);
        if (svg) iconEl.appendChild(svg);
        else iconEl.textContent = item.icon;
      }
      const labelEl = btn.querySelector(".scan-key-label");
      if (labelEl) {
        labelEl.textContent = item.display;
      }
      const subEl = btn.querySelector(".scan-key-sub");
      if (subEl && item.subLabel !== undefined) {
        subEl.textContent = item.subLabel;
        subEl.classList.toggle("is-accent", item.active === true || item.cmd === "cycle_app_theme" || item.cmd === "cycle_hl_theme");
      }
      if (typeof item.active === "boolean") {
        btn.classList.toggle("is-toggle-on", item.active);
        btn.classList.toggle("is-toggle-off", !item.active);
        const dotEl = btn.querySelector(".toggle-dot");
        if (dotEl) dotEl.textContent = item.active ? "●" : "○";
      } else {
        btn.classList.remove("is-toggle-on", "is-toggle-off");
      }
    });
  });
}

function createKeyButton(item, signPreview = null) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "scan-key";
  btn.tabIndex = -1; // Keep Space key dedicated to global single-switch listener

  if (item.kind === "suggestion") {
    btn.classList.add("scan-key--suggestion");
    btn.textContent = item.display;
  } else if (item.kind === "char") {
    if (["sign", "hasanta", "chandrabindu", "fola"].includes(item.charType)) {
      btn.classList.add(`scan-key--${item.charType}`);
    }
    btn.textContent = item.display;
    if (signPreview) {
      applyDynamicSignPresentation(btn, item, signPreview);
    }
  } else {
    btn.classList.add("scan-key--cmd");
    if (item.role) btn.classList.add(`scan-key--role-${item.role}`);
    if (typeof item.active === "boolean" && !item.subLabel) {
      btn.classList.add(item.active ? "is-toggle-on" : "is-toggle-off");
      const dotSpan = document.createElement("span");
      dotSpan.className = "toggle-dot";
      dotSpan.setAttribute("aria-hidden", "true");
      dotSpan.textContent = item.active ? "●" : "○";
      btn.appendChild(dotSpan);
    } else if (typeof item.active === "boolean") {
      btn.classList.add(item.active ? "is-toggle-on" : "is-toggle-off");
    }
    if (item.icon) {
      const iconSpan = document.createElement("span");
      iconSpan.className = "scan-key-icon";
      const svg = createSvgIcon(item.icon, 16);
      if (svg) iconSpan.appendChild(svg);
      else iconSpan.textContent = item.icon;
      btn.appendChild(iconSpan);
    }
    const labelSpan = document.createElement("span");
    labelSpan.className = "scan-key-label";
    labelSpan.textContent = item.display;
    btn.appendChild(labelSpan);
    if (item.subLabel !== undefined) {
      const subSpan = document.createElement("span");
      subSpan.className = "scan-key-sub";
      if (item.active === true || item.cmd === "cycle_app_theme" || item.cmd === "cycle_hl_theme") {
        subSpan.classList.add("is-accent");
      }
      subSpan.textContent = item.subLabel;
      btn.appendChild(subSpan);
    }
  }
  return btn;
}

function renderGrid(
  container,
  rows,
  { isWrite = false, isOverlay = false, rowClass = "", signPreview = null, groupLabels = null } = {}
) {
  container.innerHTML = "";
  const rowEls = [];
  const cellEls = [];

  // v2 3-Sheet Semantic Grouping for Write & Practice keyboards
  let wordsSheet = null;
  let lettersSheet = null;
  let actsSheet = null;
  if (isWrite && !isOverlay) {
    wordsSheet = document.createElement("div");
    wordsSheet.className = "v2-sheet v2-sheet--words";
    lettersSheet = document.createElement("div");
    lettersSheet.className = "v2-sheet v2-sheet--letters";
    actsSheet = document.createElement("div");
    actsSheet.className = "v2-sheet v2-sheet--acts";
    container.append(wordsSheet, lettersSheet, actsSheet);
  }

  rows.forEach((row, rIdx) => {
    const rowEl = document.createElement("div");
    rowEl.className = isOverlay ? "overlay-scan-row" : "scan-row";
    if (rowClass) rowEl.classList.add(rowClass);

    let targetSheet = container;
    if (isWrite && rIdx === 0) {
      rowEl.classList.add("scan-row--suggestion");
      if (row.length === 0) {
        rowEl.classList.add("is-empty-placeholder");
        rowEl.textContent = "এই অংশের জন্য শব্দ পরামর্শ নেই — বর্ণ বেছে টাইপ করুন";
      }
      if (wordsSheet) targetSheet = wordsSheet;
    } else if (isWrite && row.some((k) => k.isSmartKar)) {
      rowEl.classList.add("scan-row--smart-kar");
      if (lettersSheet) targetSheet = lettersSheet;
    } else if (isWrite && rIdx === rows.length - 1) {
      rowEl.classList.add("scan-row--recovery");
      if (actsSheet) targetSheet = actsSheet;
    } else if (
      isWrite &&
      row.some((k) => k.cmd === "space" || k.cmd === "menu" || k.cmd === "page2" || k.cmd === "page1")
    ) {
      rowEl.classList.add("scan-row--cmd");
      if (row.length === 5) rowEl.classList.add("scan-row--cmd-5");
      if (actsSheet) targetSheet = actsSheet;
    } else if (isWrite && lettersSheet) {
      targetSheet = lettersSheet;
    }

    const rowCells = [];
    row.forEach((item, cIdx) => {
      const btn = createKeyButton(item, signPreview);
      // Caregiver click support (does not steal focus); explain calmly when Caregiver is OFF
      btn.addEventListener("click", () => {
        if (!caregiverMode) {
          showFeedback("মাউস দিয়ে সরাসরি বাটন চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
          return;
        }
        handleSelectItem(item, { row: rIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
      });
      rowEl.appendChild(btn);
      rowCells.push(btn);
    });

    if (Array.isArray(groupLabels) && groupLabels[rIdx]) {
      const wrap = document.createElement("div");
      wrap.className = "settings-scan-group";
      const lbl = document.createElement("div");
      lbl.className = "settings-scan-group-label";
      lbl.textContent = groupLabels[rIdx];
      wrap.append(lbl, rowEl);
      targetSheet.appendChild(wrap);
    } else {
      targetSheet.appendChild(rowEl);
    }
    rowEls.push(rowEl);
    cellEls.push(rowCells);
  });

  if (wordsSheet && wordsSheet.children.length === 0) wordsSheet.remove();
  if (lettersSheet && lettersSheet.children.length === 0) lettersSheet.remove();
  if (actsSheet && actsSheet.children.length === 0) actsSheet.remove();

  return { rowEls, cellEls };
}

const PATIENT_CARD_META = [
  { mod: "blue", title: "স্ক্যান গতি", hint: "আলো কত তাড়াতাড়ি সরবে", readout: true },
  { mod: "purple", title: "অক্ষরের আকার", hint: "লেখা ছোট বা বড়", readout: true },
  { mod: "amber", title: "শব্দ", hint: "বিপ ও কথা", readout: false },
  { mod: "rose", title: "চোখের আরাম", hint: "থিম ও হাইলাইট", readout: false },
];

function getPatientReadoutText(cardIdx) {
  if (cardIdx === 0) return `${toBnDigits((settings.dwellMs / 1000).toFixed(1))} সেকেন্ড`;
  if (cardIdx === 1) return toBnDigits(settings.kbdFontSize);
  return "";
}

function syncPatientSettingsDOM() {
  if (!dom.settingsScanRows) return;
  const speedVal = dom.settingsScanRows.querySelector('[data-readout="0"]');
  const sizeVal = dom.settingsScanRows.querySelector('[data-readout="1"]');
  if (speedVal) speedVal.textContent = getPatientReadoutText(0);
  if (sizeVal) sizeVal.textContent = getPatientReadoutText(1);
  if (currentTab === "settings" && tabGrid?.cellEls?.length === 5) {
    const rows = buildSettingsRows({
      settings,
      adaptiveEnabled: adaptive.enabled,
      hasBaseline: Boolean(settings.baseline),
      voiceSummary: tts.getStatusSummary(),
    });
    syncGridCommandLabels(tabGrid, rows);
  }
}

function renderPatientSettingsDOM() {
  const rows = buildSettingsRows({
    settings,
    adaptiveEnabled: adaptive.enabled,
    hasBaseline: Boolean(settings.baseline),
    voiceSummary: tts.getStatusSummary(),
  });
  dom.settingsScanRows.innerHTML = "";
  const cardsGrid = document.createElement("div");
  cardsGrid.className = "patient-cards-grid";

  const rowEls = [];
  const cellEls = [];

  for (let rIdx = 0; rIdx < 4; rIdx++) {
    const meta = PATIENT_CARD_META[rIdx];
    const rowItems = rows[rIdx] || [];
    const card = document.createElement("div");
    card.className = `pcard pcard--${meta.mod}`;

    const head = document.createElement("div");
    head.className = "pcard-header";
    const titleEl = document.createElement("span");
    titleEl.className = "pcard-title";
    titleEl.textContent = meta.title;
    const hintEl = document.createElement("span");
    hintEl.className = "pcard-hint";
    hintEl.textContent = meta.hint;
    head.append(titleEl, hintEl);

    const ctrlWrap = document.createElement("div");
    ctrlWrap.className = meta.readout
      ? "pcard-controls pcard-controls--readout"
      : rowItems.length === 3
        ? "pcard-controls pcard-controls--3"
        : "pcard-controls pcard-controls--2";

    const rowCells = [];
    rowItems.forEach((item, cIdx) => {
      if (meta.readout && cIdx === 1) {
        const readout = document.createElement("div");
        readout.className = "pcard-readout";
        readout.setAttribute("aria-live", "polite");
        const pref = document.createElement("span");
        pref.className = "pcard-readout-prefix";
        pref.textContent = "এখন";
        const val = document.createElement("strong");
        val.className = "pcard-readout-value";
        val.dataset.readout = String(rIdx);
        val.textContent = getPatientReadoutText(rIdx);
        readout.append(pref, val);
        ctrlWrap.appendChild(readout);
      }
      const btn = createKeyButton(item);
      btn.classList.add("pcard-btn");
      btn.addEventListener("click", () => {
        if (!caregiverMode) {
          showFeedback("মাউস দিয়ে সরাসরি বাটন চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
          return;
        }
        handleSelectItem(item, { row: rIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
      });
      ctrlWrap.appendChild(btn);
      rowCells.push(btn);
    });

    card.append(head, ctrlWrap);
    cardsGrid.appendChild(card);
    rowEls.push(card);
    cellEls.push(rowCells);
  }

  dom.settingsScanRows.appendChild(cardsGrid);

  // Row 4: Bottom 3-button Navigation Bar
  const navRowEl = document.createElement("div");
  navRowEl.className = "patient-nav-row";
  const navItems = rows[4] || [];
  const navCells = navItems.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => {
      if (!caregiverMode) {
        showFeedback("মাউস দিয়ে সরাসরি বাটন চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
        return;
      }
      handleSelectItem(item, { row: 4, col: cIdx, selectionId: null, fromCaregiverClick: true });
    });
    navRowEl.appendChild(btn);
    return btn;
  });
  dom.settingsScanRows.appendChild(navRowEl);
  rowEls.push(navRowEl);
  cellEls.push(navCells);

  return { rows, grid: { rowEls, cellEls } };
}

function renderPhraseBoardDOM() {
  const rows = buildPhraseBoardRows(phraseCategories, activePhraseCatId);
  dom.phraseCatCol.innerHTML = "";
  dom.phraseTilesCol.innerHTML = "";
  dom.phraseNavRow.innerHTML = "";

  const rowEls = [];
  const cellEls = [];

  // Row 0: Categories column (left)
  const catRow = rows[0] || [];
  const catCells = catRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => {
      if (!caregiverMode) return;
      handleSelectItem(item, { row: 0, col: cIdx, selectionId: null, fromCaregiverClick: true });
    });
    dom.phraseCatCol.appendChild(btn);
    return btn;
  });
  rowEls.push(dom.phraseCatCol);
  cellEls.push(catCells);

  // Rows 1..k: 2-column phrase rows (right)
  const navIdx = rows.length - 1;
  if (navIdx <= 1) {
    const emptyEl = document.createElement("div");
    emptyEl.className = "phrase-empty-state";
    emptyEl.textContent =
      "এই বিভাগে এখনো কোনো বাক্য নেই — ‘পরিচর্যাকারী মোড’ চালু করে নিচে নতুন বাক্য যোগ করুন।";
    dom.phraseTilesCol.appendChild(emptyEl);
  }
  for (let rIdx = 1; rIdx < navIdx; rIdx++) {
    const pRowEl = document.createElement("div");
    pRowEl.className = "scan-row scan-row--phrases";
    const pCells = rows[rIdx].map((item, cIdx) => {
      const btn = createKeyButton(item);
      btn.addEventListener("click", () => {
        if (!caregiverMode) {
          showFeedback("মাউস দিয়ে সরাসরি বাক্য চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
          return;
        }
        handleSelectItem(item, { row: rIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
      });
      pRowEl.appendChild(btn);
      return btn;
    });
    dom.phraseTilesCol.appendChild(pRowEl);
    rowEls.push(pRowEl);
    cellEls.push(pCells);
  }

  // Final row: Back / Menu / Pause
  const navRow = rows[navIdx] || [];
  const navCells = navRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => {
      if (!caregiverMode) return;
      handleSelectItem(item, { row: navIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
    });
    dom.phraseNavRow.appendChild(btn);
    return btn;
  });
  rowEls.push(dom.phraseNavRow);
  cellEls.push(navCells);

  renderCaregiverPhraseEditor();
  return { rows, grid: { rowEls, cellEls } };
}

function renderCaregiverPhraseEditor() {
  if (!dom.caregiverPhraseBox) return;
  dom.caregiverPhraseBox.classList.toggle("is-hidden", !caregiverMode);
  if (!caregiverMode) return;

  const activeCat = phraseCategories.find((c) => c.id === activePhraseCatId) || phraseCategories[0];
  dom.caregiverPhraseList.innerHTML = "";
  if (!activeCat) return;

  activeCat.phrases.forEach((p) => {
    const item = document.createElement("div");
    item.className = "cg-phrase-item";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "cg-input";
    input.value = p.text;

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "btn-utility";
    saveBtn.textContent = "সংরক্ষণ";
    saveBtn.addEventListener("click", () => {
      const next = input.value.trim();
      if (!next) return;
      phraseCategories = savePhrases(
        updatePhraseInCategory(phraseCategories, activeCat.id, p.id, next)
      );
      scheduleCloudPhrasesPush();
      const built = renderPhraseBoardDOM();
      tabGrid = built.grid;
      tabScanner?.setRows(built.rows);
      showFeedback(`বাক্য সংরক্ষিত হয়েছে: "${next}"`);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-utility btn-utility--danger";
    delBtn.textContent = "মুছুন";
    delBtn.addEventListener("click", () => {
      const backupCategories = phraseCategories.map((c) => ({
        ...c,
        phrases: c.phrases.map((x) => ({ ...x })),
      }));
      lastDeletedPhraseBackup = backupCategories;
      phraseCategories = savePhrases(
        deletePhraseFromCategory(phraseCategories, activeCat.id, p.id)
      );
      scheduleCloudPhrasesPush();
      const built = renderPhraseBoardDOM();
      tabGrid = built.grid;
      tabScanner?.setRows(built.rows);
      showFeedback(`বাক্য মুছে ফেলা হয়েছে: "${p.text}"`, true, {
        durationMs: 6500,
        onUndo: () => {
          if (!lastDeletedPhraseBackup) return;
          phraseCategories = savePhrases(lastDeletedPhraseBackup);
          lastDeletedPhraseBackup = null;
          const restored = renderPhraseBoardDOM();
          tabGrid = restored.grid;
          tabScanner?.setRows(restored.rows);
          showFeedback("✓ মুছে ফেলা বাক্য ফিরিয়ে আনা হয়েছে।");
        },
      });
    });

    item.append(input, saveBtn, delBtn);
    dom.caregiverPhraseList.appendChild(item);
  });
}

function createScannerUI(getDomGrid, stateTextEl = null) {
  let activeRow = -1;
  let activeCell = null;

  const clearHighlights = () => {
    const { rowEls, cellEls } = getDomGrid();
    rowEls.forEach((el) => {
      el.classList.remove("scan-row-active");
      el.parentElement?.classList?.remove("is-scanning-rows");
    });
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
        rowEls[r].parentElement?.classList?.add("is-scanning-rows");
        const allowAutoScroll =
          currentTab !== "settings" &&
          !suppressScanScroll &&
          Date.now() - lastUserScrollAt > 6000;
        if (allowAutoScroll) {
          rowEls[r].scrollIntoView?.({ block: "nearest" });
        }
        suppressScanScroll = false;
        activeRow = r;
      }
      if (stateTextEl) {
        stateTextEl.textContent = `স্ক্যান চলছে · সারি ${toBnDigits(r + 1)}`;
        if (dom.v2StatusDot) dom.v2StatusDot.dataset.state = "scan";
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
        const waitMs = c === 0 ? Math.round(settings.dwellMs * 1.5) : settings.dwellMs;
        cell.style.setProperty("--scan-wait-ms", `${waitMs}ms`);
        cell.classList.add("scan-cell-active");
        const allowAutoScroll =
          currentTab !== "settings" &&
          Date.now() - lastUserScrollAt > 6000;
        if (allowAutoScroll) {
          cell.scrollIntoView?.({ block: "nearest" });
        }
        activeCell = [r, c];
      }
      if (stateTextEl) {
        stateTextEl.textContent = `স্ক্যান চলছে · সারি ${toBnDigits(r + 1)}, ঘর ${toBnDigits(c + 1)}`;
        if (dom.v2StatusDot) dom.v2StatusDot.dataset.state = "scan";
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
      if (stateTextEl) {
        stateTextEl.textContent = caregiverMode ? "পরিচর্যাকারী মোড, স্ক্যান বন্ধ" : "বিরতি। চালু করতে সুইচ চাপুন";
        if (dom.v2StatusDot) dom.v2StatusDot.dataset.state = caregiverMode ? "caregiver" : "pause";
      }
    },
    showAsleep() {
      clearHighlights();
      dom.bannerPaused.classList.add("is-hidden");
      if (!caregiverMode) {
        if (activeOverlay) {
          const card = document.querySelector(".overlay-backdrop:not(.is-hidden) .overlay-card");
          if (card && !card.querySelector(".overlay-sleep-note")) {
            const note = document.createElement("div");
            note.className = "overlay-sleep-note inline-icon-text";
            setInlineIconLabel(note, "moon", "বিশ্রাম অবস্থায় আছে — আবার চালু করতে সুইচ (Space) চাপুন।", 15);
            card.prepend(note);
          }
        } else {
          dom.bannerAsleep.classList.remove("is-hidden");
        }
      }
      if (stateTextEl) {
        stateTextEl.textContent = "বিশ্রাম অবস্থায় আছে — সুইচ চাপুন";
        if (dom.v2StatusDot) dom.v2StatusDot.dataset.state = "asleep";
      }
    },
    clear() {
      clearHighlights();
    },
  };
}

let writeGrid = { rowEls: [], cellEls: [] };
let overlayGrid = { rowEls: [], cellEls: [] };

function getWriteStructSignature(preview) {
  const karActive = Boolean(preview?.canAttachSign && preview?.signBase);
  const postMarkActive = Boolean(writePage === 2 && !karActive && preview?.canAttachMark && preview?.signBase);
  const base = karActive || postMarkActive ? preview.signBase : "";
  return `${writePage}:${karActive}:${postMarkActive}:${base}:${settings.writeLayout}:${settings.boardMode}`;
}

function renderSuggestionRowDOM(suggestions) {
  const rowEl = writeGrid.rowEls[0];
  if (!rowEl) return;
  const rows = buildWriteRows({
    page: writePage,
    suggestions,
    suggestionPage: writeSugPage,
    writeLayout: settings.writeLayout,
    signPreview: editor.getSignPreviewState(),
    boardMode: settings.boardMode,
  });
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

function updatePersonalModelBadge() {
  if (!dom.personalModelBadge) return;
  const wc = Object.keys(personalModel.words || {}).length;
  const bc = Object.keys(personalModel.bigrams || {}).length;
  dom.personalModelBadge.textContent = `শেখা শব্দ: ${toBnDigits(wc)} · জোড়া: ${toBnDigits(bc)}`;
}

function updateAccountUI(statusMsg = "", isError = false) {
  if (dom.btnAuthHeader) {
    if (currentUser) {
      const shortName = (currentUser.displayName || currentUser.email || "লগইন").split(/\s+/)[0].slice(0, 12);
      dom.btnAuthHeader.classList.add("is-signed-in");
      setInlineIconLabel(dom.btnAuthHeader, "check", `${shortName} · সিঙ্ক চালু`, 15);
      dom.btnAuthHeader.title = `লগইন করা: ${currentUser.email || currentUser.displayName || ""} — অ্যাকাউন্ট ও ডেটা খুলতে ক্লিক করুন`;
    } else {
      dom.btnAuthHeader.classList.remove("is-signed-in");
      setInlineIconLabel(dom.btnAuthHeader, "user", "Google দিয়ে লগইন", 15);
      dom.btnAuthHeader.title = "Google অ্যাকাউন্টে লগইন বা সিঙ্ক অবস্থা দেখুন (অ্যাকাউন্ট ও ডেটা খুলবে)";
    }
  }
  if (dom.accountStatusTitle) {
    dom.accountStatusTitle.textContent = currentUser
      ? `সিঙ্ক চালু: ${currentUser.displayName || currentUser.email || "Google অ্যাকাউন্ট"}`
      : "অতিথি মোড (স্থানীয়ভাবে সংরক্ষিত)";
  }
  if (dom.accountStatusDesc) {
    dom.accountStatusDesc.classList.toggle("is-error", Boolean(statusMsg && isError));
    if (statusMsg) {
      dom.accountStatusDesc.textContent = statusMsg;
    } else if (currentUser) {
      dom.accountStatusDesc.textContent =
        "ক্লাউড সিঙ্ক: শুধু সেটিংস, ফ্রেজ ও শব্দের জোড়া (bigram count) সিঙ্ক হচ্ছে — পুরো বাক্য কখনোই সিঙ্ক হয় না। (অনলাইন Gemini AI আলাদা ঐচ্ছিক অপশন — নিচে দেখুন।)";
    } else {
      dom.accountStatusDesc.textContent =
        "লগইন না করলেও সব সুবিধা স্বাভাবিকভাবে চলে। ক্লাউড সিঙ্ক: Google দিয়ে লগইন করলে শুধু সেটিংস, ফ্রেজ ও শব্দের জোড়া (bigram count) সিঙ্ক হয় — পুরো বাক্য কখনোই সিঙ্ক হয় না। (অনলাইন Gemini AI আলাদা ঐচ্ছিক অপশন — নিচে দেখুন।)";
    }
  }
  dom.btnGoogleLogin?.classList.toggle("is-hidden", Boolean(currentUser));
  dom.btnCloudSync?.classList.toggle("is-hidden", !currentUser);
  dom.btnGoogleLogout?.classList.toggle("is-hidden", !currentUser);
  updatePersonalModelBadge();
}

function scheduleCloudSettingsPush() {
  if (!currentUser) return;
  clearTimeout(settingsSyncTimer);
  settingsSyncTimer = setTimeout(() => {
    if (!currentUser) return;
    pushUserSettings(currentUser.uid, settings).catch((err) => {
      console.warn("Settings sync skipped:", err);
    });
  }, 1500);
}

function scheduleCloudPhrasesPush() {
  if (!currentUser) return;
  clearTimeout(phrasesSyncTimer);
  phrasesSyncTimer = setTimeout(() => {
    if (!currentUser) return;
    pushUserPhrases(currentUser.uid, phraseCategories).catch((err) => {
      console.warn("Phrases sync skipped:", err);
    });
  }, 1200);
}

function scheduleNgramFlush() {
  if (!currentUser || !hasAnyTrainingData(pendingNgramDelta)) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    flushPendingNgramsNow();
  }, 4000);
}

async function flushPendingNgramsNow() {
  if (!currentUser || !hasAnyTrainingData(pendingNgramDelta)) return;
  const uid = currentUser.uid;
  const snapshotDelta = pendingNgramDelta;
  pendingNgramDelta = { words: {}, bigrams: {}, updatedAt: 0 };
  savePendingDelta(pendingNgramDelta);
  try {
    const merged = await flushNgramDeltas(uid, snapshotDelta, personalModel);
    personalModel = savePersonalModel(mergeNgramModels(personalModel, merged, "max"));
    updatePersonalModelBadge();
  } catch (err) {
    // Restore unsynced delta so zero learning data is ever lost offline
    pendingNgramDelta = savePendingDelta(mergeNgramModels(pendingNgramDelta, snapshotDelta, "add"));
    console.warn("N-gram sync deferred:", err);
  }
}

function learnFinalizedWord(prevWord, nextWord) {
  const res = recordWordSequence(personalModel, prevWord, nextWord);
  if (!res.changed) return;
  personalModel = savePersonalModel(res.model);
  pendingNgramDelta = savePendingDelta(mergeNgramModels(pendingNgramDelta, res.delta, "add"));
  lastWriteWordPrev = sanitizeWord(nextWord);
  updatePersonalModelBadge();
  scheduleNgramFlush();
}

function getLastSentenceWords(maxCount = 3) {
  const text = editor.getPlainText();
  const lastBreak = Math.max(text.lastIndexOf("।"), text.lastIndexOf("?"));
  const activeSentence = (lastBreak === -1 ? text : text.slice(lastBreak + 1)).trim();
  if (!activeSentence) return [];
  return activeSentence
    .split(/\s+/)
    .map((w) => sanitizeWord(w))
    .filter(Boolean)
    .slice(-maxCount);
}

function setAiBadgeVisible(show) {
  geminiActiveForContext = Boolean(show);
  dom.aiStatusBadge?.classList.toggle("is-hidden", !geminiActiveForContext);
}

function cancelPendingGemini() {
  if (geminiAbortController) {
    try {
      geminiAbortController.abort();
    } catch {}
    geminiAbortController = null;
  }
}

async function maybeFetchGeminiSuggestions(localList) {
  cancelPendingGemini();
  setAiBadgeVisible(false);

  if (currentTab !== "write" || activeOverlay) return;
  if (!settings.geminiEnabled) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  // Only fetch next-word predictions when current word prefix is empty
  if (editor.getPrefix().trim()) return;

  const lastWords = getLastSentenceWords(3);
  if (lastWords.length === 0) return;
  const lastWord = lastWords[lastWords.length - 1];
  const hasStrongSharedBg = Object.keys(lexicon.bigram || {}).some((pair) =>
    pair.startsWith(`${lastWord} `)
  );
  const hasPersonalBg = getPersonalBigramCount(personalModel, lastWord, localList[0] || "") > 0;
  // Skip API call if a single word already has 5 solid local matches; always enrich 2+ word contexts
  if (lastWords.length < 2 && localList.length >= 5 && (hasStrongSharedBg || hasPersonalBg)) {
    return;
  }

  const cacheKey = lastWords.join(" ");
  const applyGemini = (geminiWords) => {
    if (!Array.isArray(geminiWords) || geminiWords.length === 0) return;
    if (getLastSentenceWords(3).join(" ") !== cacheKey || editor.getPrefix().trim()) return;
    const merged = mergeSuggestions(localList, geminiWords, { maxLocalLead: 3, maxTotal: 10 });
    currentSuggestions = merged;
    setAiBadgeVisible(true);

    const nextRows = buildWriteRows({
      page: writePage,
      suggestions: currentSuggestions,
      suggestionPage: writeSugPage,
      writeLayout: settings.writeLayout,
      signPreview: editor.getSignPreviewState(),
      boardMode: settings.boardMode,
    });
    writeScanner.setRows(nextRows);

    // Mid-scan safety: never yank Row 0 buttons while Row 0 is actively highlighted
    const scanningRow0 =
      !writeScanner.paused && !writeScanner.asleep && writeScanner.r === 0;
    if (scanningRow0) {
      pendingRow0Render = true;
    } else {
      renderSuggestionRowDOM(currentSuggestions);
      pendingRow0Render = false;
    }
  };

  const cached = geminiCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < GEMINI_CACHE_TTL_MS) {
    applyGemini(cached.suggestions);
    return;
  }

  const controller = new AbortController();
  geminiAbortController = controller;
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_CLIENT_TIMEOUT_MS);

  try {
    const res = await fetch("/api/gemini", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lastWords }),
      signal: controller.signal,
    });
    if (!res.ok) return;
    const data = await res.json();
    if (!data?.ok || !Array.isArray(data.suggestions) || data.suggestions.length === 0) return;
    geminiCache.set(cacheKey, { ts: Date.now(), suggestions: data.suggestions });
    if (geminiCache.size > 100) {
      const oldestKey = geminiCache.keys().next().value;
      geminiCache.delete(oldestKey);
    }
    applyGemini(data.suggestions);
  } catch {
    // Silent fallback: offline/timeout/local dev server without /api/gemini never disturbs scanning
  } finally {
    clearTimeout(timeoutId);
    if (geminiAbortController === controller) {
      geminiAbortController = null;
    }
  }
}

async function syncAfterLogin(user) {
  currentUser = user;
  if (!user) {
    updateAccountUI();
    return;
  }
  updateAccountUI("ক্লাউড থেকে আপনার সেটিংস, ফ্রেজ ও শব্দের জোড়া আনা হচ্ছে…");
  try {
    const remote = await pullUserCloudData(user.uid);

    // 1. Merge n-grams safely (max avoids double-counting across devices)
    if (remote.ngrams) {
      const localHas = hasAnyTrainingData(personalModel);
      const merged = mergeNgramModels(remote.ngrams, personalModel, "max");
      personalModel = savePersonalModel(merged);
      pendingNgramDelta = savePendingDelta({ words: {}, bigrams: {}, updatedAt: 0 });
      if (localHas) {
        await flushNgramDeltas(user.uid, { words: {}, bigrams: {}, updatedAt: 0 }, merged).catch(() => {});
      }
    } else if (hasAnyTrainingData(personalModel)) {
      await flushNgramDeltas(user.uid, { words: {}, bigrams: {}, updatedAt: 0 }, personalModel).catch(() => {});
      pendingNgramDelta = savePendingDelta({ words: {}, bigrams: {}, updatedAt: 0 });
    }

    // 2. Settings: prefer cloud if present, otherwise seed cloud from local.
    //    If remote settings lacked current geminiConsentV, write the migrated false back once.
    if (remote.settings) {
      settings = saveSettings(remote.settings);
      applyVisualSettings(settings);
      logger.setSessionLabel(settings.sessionLabel);
      tts.setPreferredVoiceURI(settings.voiceURI);
      writeScanner?.setDwell(settings.dwellMs);
      tabScanner?.setDwell(settings.dwellMs);
      if (remote.settingsMigrated) {
        await pushUserSettings(user.uid, {
          ...settings,
          geminiEnabled: false,
          geminiConsentV: GEMINI_CONSENT_VERSION,
        }).catch(() => {});
      }
    } else {
      await pushUserSettings(user.uid, settings).catch(() => {});
    }

    // 3. Phrases: prefer cloud if present, otherwise seed cloud from local
    if (remote.phrases && remote.phrases.length > 0) {
      phraseCategories = savePhrases(remote.phrases);
      if (currentTab === "phrases") {
        const built = renderPhraseBoardDOM();
        tabGrid = built.grid;
        tabScanner?.setRows(built.rows);
      }
    } else if (phraseCategories.length > 0) {
      await pushUserPhrases(user.uid, phraseCategories).catch(() => {});
    }

    refreshSuggestions({ immediateRow0: true, immediateGrid: currentTab === "write" });
    updateAccountUI();
    showFeedback("✓ Google অ্যাকাউন্টের সাথে সিঙ্ক সম্পন্ন হয়েছে।");
  } catch (err) {
    console.warn("Cloud pull failed:", err);
    const msg = formatFirebaseErrorBn(err);
    updateAccountUI(msg, true);
  }
}

function refreshSuggestions({ immediateRow0 = false, immediateGrid = false } = {}) {
  cancelPendingGemini();
  setAiBadgeVisible(false);
  writeSugPage = 0;
  currentSuggestions = suggestLocal(
    editor.getPrefix(),
    editor.getPrevWord(),
    lexicon.words,
    lexicon.bigram,
    10,
    personalModel
  );
  const signPreview = editor.getSignPreviewState();
  const nextSig = getWriteStructSignature(signPreview);
  const structChanged = nextSig !== lastWriteSig;
  const nextRows = buildWriteRows({
    page: writePage,
    suggestions: currentSuggestions,
    suggestionPage: writeSugPage,
    writeLayout: settings.writeLayout,
    signPreview,
    boardMode: settings.boardMode,
  });
  writeScanner.setRows(nextRows);
    if (structChanged) {
      if (immediateGrid) {
        rebuildWriteKeyboard({ restart: Boolean(immediateGrid === "restart") });
      } else {
        pendingGridRebuild = true;
      }
      return;
    }
  updateDynamicSignKeys(writeGrid, nextRows, editor);
  if (immediateRow0) {
    renderSuggestionRowDOM(currentSuggestions);
    pendingRow0Render = false;
  } else {
    pendingRow0Render = true;
  }
}

function rebuildWriteKeyboard({ restart = false } = {}) {
  const signPreview = editor.getSignPreviewState();
  const rows = buildWriteRows({
    page: writePage,
    suggestions: currentSuggestions,
    suggestionPage: writeSugPage,
    writeLayout: settings.writeLayout,
    signPreview,
    boardMode: settings.boardMode,
  });
  lastWriteSig = getWriteStructSignature(signPreview);
  const hasSmartKar = Boolean(signPreview.canAttachSign && signPreview.signBase);
  dom.keyboardRows?.closest(".keyboard-panel")?.classList.toggle("has-smart-kar", hasSmartKar);
  const layoutTag = settings.writeLayout === "alphabetical" ? "বর্ণানুক্রমিক" : "ফ্রিকোয়েন্সি";
  if (hasSmartKar) {
    const extraKarHint = writePage === 1 ? " · আরও কার (কূ/কৃ/কৈ/কৌ): ‘আরও বর্ণ’" : "";
    dom.kbdPageLabel.textContent = `‘${signPreview.signBase}’-এর কার-চিহ্ন${extraKarHint}`;
    dom.kbdPageLabel.classList.remove("is-empty");
  } else if (writePage === 2) {
    dom.kbdPageLabel.textContent = `${layoutTag} — পেজ ২ (অতিরিক্ত বর্ণ ও যুক্তাক্ষর)`;
    dom.kbdPageLabel.classList.remove("is-empty");
  } else if (settings.writeLayout === "alphabetical") {
    dom.kbdPageLabel.textContent = "বর্ণানুক্রমিক কিবোর্ড — পেজ ১";
    dom.kbdPageLabel.classList.remove("is-empty");
  } else {
    dom.kbdPageLabel.textContent = "";
    dom.kbdPageLabel.classList.add("is-empty");
  }
  writeGrid = renderGrid(dom.keyboardRows, rows, {
    isWrite: true,
    signPreview,
  });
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
    showFeedback("ফরম্যাটসহ PDF ফাইল ডাউনলোড হয়েছে।", false, { icon: "fileText" });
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
    showFeedback("ফরম্যাটসহ Word (.docx) ফাইল ডাউনলোড হয়েছে।", false, { icon: "fileText" });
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
    dom.adaptiveOverlayDesc.textContent = `বেসলাইন মাপা চলছে: ${toBnDigits(adaptive.calibrationSamples.length)}/১০ টি নির্বাচন সম্পন্ন হয়েছে।`;
  } else if (settings.baseline) {
    dom.adaptiveOverlayDesc.textContent = `বেসলাইন প্রস্তুত (মধ্যক ${toBnDigits((settings.baseline.baseSelMs / 1000).toFixed(1))} সে., স্থির গতি ${toBnDigits(settings.baseline.baseDwellMs)} ms)। প্রতি ১০টি নির্বাচনে গতি মানিয়ে নেবে।`;
  } else {
    dom.adaptiveOverlayDesc.textContent =
      "স্বয়ংক্রিয় গতি শুরুতে বন্ধ থাকে। আগে স্থির গতিতে ১০টি এক-সুইচ নির্বাচন করে বেসলাইন মাপুন।";
  }
}

function recordTypingSelectionForAdaptive(kind, meta) {
  if (!meta) return;
  if (meta.fromCaregiverClick) {
    if (adaptive.calibrating) {
      showFeedback(
        "বেসলাইন কেবল এক-সুইচ (Space) মোডে মাপা হয় — পরিচর্যাকারী মোড বন্ধ করে Space চাপুন।",
        true
      );
    }
    return;
  }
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
    showFeedback(`বেসলাইন মাপা হচ্ছে: ${toBnDigits(res.count)}/১০`, false, { icon: "clock" });
  }
}

function getCurrentTargetSentence() {
  return COVERAGE_20_SENTENCES[practiceSentenceIdx]?.text || "আমি পানি খাবো।";
}

function populatePracticeControls() {
  if (dom.practiceSentenceSelect && dom.practiceSentenceSelect.options.length === 0) {
    COVERAGE_20_SENTENCES.forEach((s, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = `${toBnDigits(idx + 1)}. [${s.category}] ${s.text}`;
      dom.practiceSentenceSelect.appendChild(opt);
    });
  }
  if (dom.practiceSentenceSelect) dom.practiceSentenceSelect.value = String(practiceSentenceIdx);
  if (dom.practiceModeSelect) dom.practiceModeSelect.value = practiceMode;
}

function resetPracticeTrial({ hideBanner = true } = {}) {
  practiceEditor.chars = [];
  practiceEditor.undoStack = [];
  practiceEditor.version = 0;
  practicePage = 1;
  practiceTrial = {
    startedAt: null,
    selectedItems: 0,
    physicalPresses: 0,
    usedMouse: false,
    correctedErrors: 0,
    undoneIds: new Set(),
    completed: false,
  };
  if (hideBanner && dom.practiceResultBanner) {
    dom.practiceResultBanner.classList.add("is-hidden");
  }
  logger.setLayoutMode(practiceMode);
  logger.setTargetSentence(getCurrentTargetSentence());
  refreshPracticeSuggestions({ immediateRow0: false });
  renderPracticeDisplay();
}

function getPracticeKlmCache() {
  const target = getCurrentTargetSentence();
  const est = predictSmartWriteKlmSentence({
    sentence: target,
    writeLayout: practiceMode === "plain_alpha" ? "alphabetical" : "frequency",
    usePrediction: practiceMode === "frequency_prediction",
    words: lexicon.words,
    bigram: lexicon.bigram,
    dwellMs: settings.dwellMs,
  });
  const plainEst = predictSmartWriteKlmSentence({
    sentence: target,
    writeLayout: "alphabetical",
    usePrediction: false,
    words: lexicon.words,
    bigram: lexicon.bigram,
    dwellMs: settings.dwellMs,
  });
  return { est, plainEst };
}

function renderPracticeDisplay() {
  if (!dom.practiceTargetText || !dom.practiceTypedText) return;
  const target = getCurrentTargetSentence();
  const typed = practiceEditor.getPlainText();
  const normTarget = normalizeBangla(target);
  const normTyped = normalizeBangla(typed);

  let matchLen = 0;
  while (matchLen < normTarget.length && matchLen < normTyped.length && normTarget[matchLen] === normTyped[matchLen]) {
    matchLen++;
  }

  dom.practiceSentIdx.textContent = `${toBnDigits(practiceSentenceIdx + 1)}/${toBnDigits(COVERAGE_20_SENTENCES.length)}`;
  dom.practiceTargetText.innerHTML = "";
  const okSpan = document.createElement("span");
  okSpan.className = "practice-match-ok";
  okSpan.textContent = normTarget.slice(0, matchLen);
  const restSpan = document.createElement("span");
  restSpan.className = "practice-match-rest";
  restSpan.textContent = normTarget.slice(matchLen);
  dom.practiceTargetText.append(okSpan, restSpan);

  dom.practiceTypedText.textContent = typed;

  const elapsedMs = practiceTrial.startedAt ? Math.max(0, Date.now() - practiceTrial.startedAt) : 0;
  const { est, plainEst } = getPracticeKlmCache();
  const isMouseOnly = practiceTrial.usedMouse && practiceTrial.physicalPresses === 0;
  const m = computeTrialMetrics({
    target,
    typed,
    elapsedMs,
    selectedItems: practiceTrial.selectedItems,
    physicalPresses: practiceTrial.physicalPresses,
    correctedErrors: practiceTrial.correctedErrors,
    plainBaselinePresses: plainEst.estimatedPresses,
  });

  const pills = [
    `<span class="practice-metric-pill">অনুমানিত সময়: ${toBnDigits((est.estimatedMs / 1000).toFixed(1))} সে. (${toBnDigits(est.estimatedPresses)} চাপ)</span>`,
    `<span class="practice-metric-pill">মাপা সময়: ${toBnDigits(m.elapsedSec)} সে.</span>`,
    `<span class="practice-metric-pill">নির্বাচন: ${toBnDigits(m.selectedItems)} · সুইচ চাপ: ${toBnDigits(m.physicalPresses)}</span>`,
    `<span class="practice-metric-pill">সংশোধিত ভুল: ${toBnDigits(m.correctedErrors)}</span>`,
    `<span class="practice-metric-pill">বাটন সাশ্রয়: ${toBnDigits(m.textSelectionSavingsPct)}%</span>`,
  ];
  if (isMouseOnly) {
    pills.push(
      `<span class="practice-mouse-note">মাউস ক্লিক — সুইচ সাশ্রয় ও গতির সঠিক মাপ পেতে এক-সুইচ (Space) ব্যবহার করুন</span>`
    );
  } else {
    pills.push(
      `<span class="practice-metric-pill">বর্ণ/মিনিট: ${toBnDigits(m.cpm)}</span>`,
      `<span class="practice-metric-pill">সুইচ সাশ্রয় (ক-এর তুলনায়): ${toBnDigits(m.switchActivationSavingsPct)}%</span>`
    );
  }
  dom.practiceMetricsBar.innerHTML = pills.join("");
}

function getPracticeStructSignature(preview) {
  const karActive = Boolean(preview?.canAttachSign && preview?.signBase);
  const postMarkActive = Boolean(practicePage === 2 && !karActive && preview?.canAttachMark && preview?.signBase);
  const base = karActive || postMarkActive ? preview.signBase : "";
  return `${practicePage}:${karActive}:${postMarkActive}:${base}:${practiceMode}`;
}

function refreshPracticeSuggestions({ immediateRow0 = false, immediateGrid = false } = {}) {
  practiceSuggestions =
    practiceMode === "frequency_prediction"
      ? suggestLocal(
          practiceEditor.getPrefix(),
          practiceEditor.getPrevWord(),
          lexicon.words,
          lexicon.bigram,
          5
        )
      : [];
  const signPreview = practiceEditor.getSignPreviewState();
  const nextSig = getPracticeStructSignature(signPreview);
  const structChanged = nextSig !== lastPracticeSig;
  const nextRows = buildPracticeRows({
    page: practicePage,
    suggestions: practiceSuggestions,
    layoutMode: practiceMode,
    signPreview,
  });
  if (currentTab === "practice" && tabScanner) {
    tabScanner.setRows(nextRows);
    if (structChanged) {
      if (immediateGrid) {
        const builtRows = buildActiveTabView("practice");
        tabScanner.setRows(builtRows);
        if (immediateGrid === "restart" && !caregiverMode && !activeOverlay) {
          tabScanner.start();
        }
      } else {
        pendingTabRebuild = true;
      }
      return;
    }
    updateDynamicSignKeys(tabGrid, nextRows, practiceEditor);
  }
  if (immediateRow0 && currentTab === "practice" && tabGrid.rowEls[0]) {
    const rowEl = tabGrid.rowEls[0];
    const sugRow = nextRows[0];
    rowEl.innerHTML = "";
    rowEl.classList.remove("is-empty-placeholder", "scan-row-active");
    if (sugRow.length === 0) {
      rowEl.classList.add("is-empty-placeholder");
      rowEl.textContent =
        practiceMode === "frequency_prediction"
          ? "এই অংশের জন্য শব্দ পরামর্শ নেই"
          : "এই মূল্যায়ন মোডে শব্দ পরামর্শ বন্ধ (A/B তুলনা)";
      tabGrid.cellEls[0] = [];
    } else {
      const cells = [];
      sugRow.forEach((item, cIdx) => {
        const btn = createKeyButton(item);
        btn.addEventListener("click", () => {
          if (!caregiverMode) return;
          handleSelectItem(item, { row: 0, col: cIdx, selectionId: null, fromCaregiverClick: true });
        });
        rowEl.appendChild(btn);
        cells.push(btn);
      });
      tabGrid.cellEls[0] = cells;
    }
  }
}

function completePracticeTrial() {
  if (practiceTrial.completed) return;
  practiceTrial.completed = true;
  const target = getCurrentTargetSentence();
  const typed = practiceEditor.getPlainText();
  const elapsedMs = practiceTrial.startedAt ? Math.max(0, Date.now() - practiceTrial.startedAt) : 0;
  const { est, plainEst } = getPracticeKlmCache();
  const isMouseOnly = practiceTrial.usedMouse && practiceTrial.physicalPresses === 0;
  const m = computeTrialMetrics({
    target,
    typed,
    elapsedMs,
    selectedItems: practiceTrial.selectedItems,
    physicalPresses: practiceTrial.physicalPresses,
    correctedErrors: practiceTrial.correctedErrors,
    plainBaselinePresses: plainEst.estimatedPresses,
  });

  logger.log("trial_completed", {
    dwellMs: tabScanner?.dwell ?? settings.dwellMs,
    targetSentence: target,
    layoutMode: practiceMode,
    elapsedMs,
    note: `input=${isMouseOnly ? "mouse" : "switch"};klmMs=${est.estimatedMs};cpm=${m.cpm};sel=${m.selectedItems};press=${m.physicalPresses};corrErr=${m.correctedErrors};uncorrErr=${m.uncorrectedErrors};textSav=${m.textSelectionSavingsPct}%;switchSav=${m.switchActivationSavingsPct}%`,
  });
  updateLogCount();
  renderPracticeDisplay();

  if (dom.practiceResultBanner && dom.practiceResultText) {
    dom.practiceResultText.textContent = isMouseOnly
      ? `✓ বাক্য সম্পন্ন (মাউস ক্লিক)! মাপা সময় ${toBnDigits(m.elapsedSec)} সে. · বাটন সাশ্রয়: ${toBnDigits(m.textSelectionSavingsPct)}% · সুইচ চাপ/সাশ্রয় মাপতে এক-সুইচ মোডে Space দিয়ে অনুশীলন করুন।`
      : `✓ অনুশীলন সম্পন্ন! মাপা সময় ${toBnDigits(m.elapsedSec)} সে. (অনুমানিত ${toBnDigits((est.estimatedMs / 1000).toFixed(1))} সে.) · ` +
        `বর্ণ/মিনিট: ${toBnDigits(m.cpm)} · ভুল (সংশোধিত/অসংশোধিত): ${toBnDigits(m.correctedErrors)}/${toBnDigits(m.uncorrectedErrors)} · ` +
        `বাটন সাশ্রয়: ${toBnDigits(m.textSelectionSavingsPct)}% · সুইচ সাশ্রয় (ক-এর তুলনায়): ${toBnDigits(m.switchActivationSavingsPct)}%`;
    dom.practiceResultBanner.classList.remove("is-hidden");
  }
}

function handleSelectItem(item, meta) {
  updateLogCount();
  const inPractice = currentTab === "practice" && !activeOverlay;
  const targetEd = inPractice ? practiceEditor : editor;
  if (inPractice && meta?.fromCaregiverClick && (item.kind === "char" || item.kind === "suggestion" || item.cmd === "space")) {
    if (practiceTrial.startedAt === null) practiceTrial.startedAt = Date.now();
    practiceTrial.usedMouse = true;
  }

  if (item.kind === "char") {
    const prevWasSugSpace = !inPractice && targetEd._lastWasSugSpace;
    const res = targetEd.insertChar(item.output, item.charType, meta.selectionId);
    if (!res.ok) {
      playSwitchSound(false);
      showFeedback(res.reasonBn, true);
    } else if (inPractice) {
      playSwitchSound(true);
      practiceTrial.selectedItems++;
      renderPracticeDisplay();
      refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      if (normalizeBangla(practiceEditor.getPlainText().trim()) === normalizeBangla(getCurrentTargetSentence().trim())) {
        completePracticeTrial();
      }
    } else {
      playSwitchSound(true);
      if (item.output === "।" || item.output === "?") {
        if (!prevWasSugSpace) {
          const beforePunct = targetEd.getPlainText().slice(0, -item.output.length).trim();
          const lastWord = beforePunct ? beforePunct.split(/\s+/).pop() : "";
          if (lastWord) {
            learnFinalizedWord(lastWriteWordPrev, lastWord);
          }
          maybeSpeakCompletedWord(lastWord);
        }
        lastWriteWordPrev = "";
      }
      renderEditor();
      refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      recordTypingSelectionForAdaptive("char", meta);
    }
    return "continue";
  }

  if (item.kind === "suggestion") {
    const prevBeforeSug = inPractice ? "" : targetEd.getPrevWord();
    targetEd.acceptSuggestion(item.word, meta.selectionId);
    if (inPractice) {
      practiceTrial.selectedItems++;
      renderPracticeDisplay();
      refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      if (normalizeBangla(practiceEditor.getPlainText().trim()) === normalizeBangla(getCurrentTargetSentence().trim())) {
        completePracticeTrial();
      }
    } else {
      learnFinalizedWord(prevBeforeSug, item.word);
      maybeSpeakCompletedWord(item.word);
      renderEditor();
      refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      maybeFetchGeminiSuggestions(currentSuggestions);
      recordTypingSelectionForAdaptive("suggestion", meta);
    }
    return "continue";
  }

  // Command handling
  switch (item.cmd) {
    case "space": {
      const textBeforeSpace = !inPractice ? targetEd.getPlainText() : "";
      const prevWasSug = !inPractice && targetEd._lastWasSugSpace;
      targetEd.insertSpace(meta.selectionId);
      if (inPractice) {
        practiceTrial.selectedItems++;
        renderPracticeDisplay();
        refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      } else {
        const finishedWord = targetEd.getPrevWord();
        if (!prevWasSug && textBeforeSpace.trim() && finishedWord && !/[।?]$/.test(finishedWord)) {
          learnFinalizedWord(lastWriteWordPrev, finishedWord);
        }
        maybeSpeakCompletedWord(finishedWord);
        renderEditor();
        refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
        maybeFetchGeminiSuggestions(currentSuggestions);
        recordTypingSelectionForAdaptive("space", meta);
      }
      return "continue";
    }

    case "backspace":
      targetEd.backspace();
      if (inPractice) {
        renderPracticeDisplay();
        refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      } else {
        lastWriteWordPrev = sanitizeWord(targetEd.getPrevWord());
        renderEditor();
        refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      }
      return "continue";

    case "undo":
    case "practice_undo": {
      const res = targetEd.undo();
      if (!res.ok) {
        showFeedback("পূর্বাবস্থায় ফেরার মতো কিছু নেই।", false);
      } else if (inPractice) {
        renderPracticeDisplay();
        refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
        showFeedback("আগের অবস্থায় ফিরে এসেছে (Undo)।");
      } else {
        renderEditor();
        refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
        showFeedback("আগের অবস্থায় ফিরে এসেছে (Undo)।");
      }
      return "continue";
    }

    case "more_words": {
      writeSugPage = writeSugPage === 0 ? 1 : 0;
      const nextRows = buildWriteRows({
        page: writePage,
        suggestions: currentSuggestions,
        suggestionPage: writeSugPage,
        writeLayout: settings.writeLayout,
        signPreview: editor.getSignPreviewState(),
        boardMode: settings.boardMode,
      });
      writeScanner.setRows(nextRows);
      if (meta.fromCaregiverClick) {
        renderSuggestionRowDOM(currentSuggestions);
        pendingRow0Render = false;
      } else {
        pendingRow0Render = true;
      }
      return "continue";
    }

    case "page2":
      if (inPractice) {
        practicePage = 2;
        if (meta.fromCaregiverClick) {
          const rows = buildActiveTabView("practice");
          tabScanner?.setRows(rows);
        } else {
          pendingTabRebuild = true;
          tabScanner?.setRows(
            buildPracticeRows({
              page: practicePage,
              suggestions: practiceSuggestions,
              layoutMode: practiceMode,
              signPreview: practiceEditor.getSignPreviewState(),
            })
          );
        }
      } else {
        writePage = 2;
        if (meta.fromCaregiverClick) {
          rebuildWriteKeyboard({ restart: false });
        } else {
          pendingGridRebuild = true;
          writeScanner.setRows(
            buildWriteRows({
              page: writePage,
              suggestions: currentSuggestions,
              suggestionPage: writeSugPage,
              writeLayout: settings.writeLayout,
              signPreview: editor.getSignPreviewState(),
              boardMode: settings.boardMode,
            })
          );
        }
      }
      return "continue";

    case "page1":
      if (inPractice) {
        practicePage = 1;
        if (meta.fromCaregiverClick) {
          const rows = buildActiveTabView("practice");
          tabScanner?.setRows(rows);
        } else {
          pendingTabRebuild = true;
          tabScanner?.setRows(
            buildPracticeRows({
              page: practicePage,
              suggestions: practiceSuggestions,
              layoutMode: practiceMode,
              signPreview: practiceEditor.getSignPreviewState(),
            })
          );
        }
      } else {
        writePage = 1;
        if (meta.fromCaregiverClick) {
          rebuildWriteKeyboard({ restart: false });
        } else {
          pendingGridRebuild = true;
          writeScanner.setRows(
            buildWriteRows({
              page: writePage,
              suggestions: currentSuggestions,
              suggestionPage: writeSugPage,
              writeLayout: settings.writeLayout,
              signPreview: editor.getSignPreviewState(),
              boardMode: settings.boardMode,
            })
          );
        }
      }
      return "continue";

    case "quick_call": {
      const hasVoice = tts.getStatusSummary().hasBanglaVoice;
      playAlertChime(hasVoice ? 1 : 3);
      if (hasVoice) {
        tts.speak("দয়া করে একটু কাছে আসুন, আমার সহায়তা প্রয়োজন।");
        showFeedback("সাহায্যের ডাক ও কণ্ঠ পাঠানো হয়েছে — দয়া করে কাছে আসুন!", true, { icon: "bell" });
      } else {
        showFeedback("বাংলা ভয়েস নেই — ৩ বার সতর্কতা রিং বাজানো হয়েছে! দয়া করে কাছে আসুন।", true, { icon: "bell" });
      }
      return "continue";
    }

    case "speak": {
      const text = targetEd.getPlainText();
      const res = tts.speak(text);
      if (!res.ok) {
        showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
      } else {
        showFeedback(`বলা হচ্ছে: "${text.trim()}"`, false, { icon: "volume" });
      }
      return "continue";
    }

    case "practice_complete":
      completePracticeTrial();
      return "continue";

    case "practice_reset":
      resetPracticeTrial();
      if (meta.fromCaregiverClick) {
        const rows = buildActiveTabView("practice");
        tabScanner?.setRows(rows);
      } else {
        pendingTabRebuild = true;
        tabScanner?.setRows(
          buildPracticeRows({
            page: practicePage,
            suggestions: practiceSuggestions,
            layoutMode: practiceMode,
            signPreview: practiceEditor.getSignPreviewState(),
          })
        );
      }
      showFeedback("অনুশীলন বাক্যটি নতুন করে শুরু হয়েছে।");
      return "continue";

    case "practice_next_sentence":
      practiceSentenceIdx = (practiceSentenceIdx + 1) % COVERAGE_20_SENTENCES.length;
      populatePracticeControls();
      resetPracticeTrial();
      if (meta.fromCaregiverClick) {
        const rows = buildActiveTabView("practice");
        tabScanner?.setRows(rows);
      } else {
        pendingTabRebuild = true;
        tabScanner?.setRows(
          buildPracticeRows({
            page: practicePage,
            suggestions: practiceSuggestions,
            layoutMode: practiceMode,
            signPreview: practiceEditor.getSignPreviewState(),
          })
        );
      }
      return "continue";

    case "practice_cycle_mode":
      practiceMode = cycleOption(practiceMode, [
        "plain_alpha",
        "frequency_only",
        "frequency_prediction",
      ]);
      populatePracticeControls();
      resetPracticeTrial();
      if (meta.fromCaregiverClick) {
        const rows = buildActiveTabView("practice");
        tabScanner?.setRows(rows);
      } else {
        pendingTabRebuild = true;
        tabScanner?.setRows(
          buildPracticeRows({
            page: practicePage,
            suggestions: practiceSuggestions,
            layoutMode: practiceMode,
            signPreview: practiceEditor.getSignPreviewState(),
          })
        );
      }
      showFeedback(`পরীক্ষার মোড পরিবর্তন: ${practiceMode}`);
      return "continue";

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
        syncGridCommandLabels(overlayGrid, rows);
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
        syncGridCommandLabels(overlayGrid, rows);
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
      if (activeOverlay) {
        closeOverlay({ resumeWrite: false });
        switchTab("write");
      } else {
        switchTab("write");
      }
      showFeedback("Baseline মাপা শুরু হয়েছে — লিখুন পাতায় স্থির গতিতে ১০টি অক্ষর বা শব্দ নির্বাচন করুন।", false, { icon: "clock" });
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
      if (activeOverlay === "adaptive") {
        const rows = buildAdaptiveMenuRows({
          hasBaseline: Boolean(settings.baseline),
          enabled: adaptive.enabled,
          calibrating: adaptive.calibrating,
        });
        if (meta.fromCaregiverClick) {
          overlayGrid = renderGrid(dom.adaptiveRows, rows, { isOverlay: true });
          overlayScanner?.setRows(rows);
        } else {
          syncGridCommandLabels(overlayGrid, rows);
          pendingOverlayRows = { kind: "adaptive", rows };
          overlayScanner?.setRows(rows);
        }
      } else if (currentTab === "settings") {
        const built = renderPatientSettingsDOM();
        if (meta.fromCaregiverClick) {
          tabGrid = built.grid;
          tabScanner?.setRows(built.rows);
        } else {
          syncPatientSettingsDOM();
          pendingTabRebuild = true;
          tabScanner?.setRows(built.rows);
        }
      }
      showFeedback(nextOn ? "অ্যাডাপটিভ গতি চালু হয়েছে।" : "অ্যাডাপটিভ গতি বন্ধ করা হয়েছে।", false, {
        icon: nextOn ? "zap" : "",
      });
      return "continue";
    }

    case "phrase_category": {
      activePhraseCatId = item.categoryId;
      if (meta.fromCaregiverClick) {
        const built = renderPhraseBoardDOM();
        tabGrid = built.grid;
        tabScanner?.setRows(built.rows);
      } else {
        pendingTabRebuild = true;
        tabScanner?.setRows(buildPhraseBoardRows(phraseCategories, activePhraseCatId));
      }
      return "continue";
    }

    case "speak_phrase": {
      dom.phraseSpeakStatus.classList.add("inline-icon-text");
      setInlineIconLabel(dom.phraseSpeakStatus, "volume", `"${item.text}"`, 14);
      tts.playPhraseAudio(item.audio, item.text).then((res) => {
        if (res && !res.ok) {
          showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
        } else {
          showFeedback(`বলা হচ্ছে: "${item.text}"`, false, { icon: "volume" });
        }
      });
      return "continue";
    }

    case "cycle_app_theme":
    case "toggle_write_layout":
    case "toggle_board_mode":
    case "toggle_sound_feedback":
    case "toggle_auto_speak":
    case "toggle_gemini":
    case "cycle_kbd_font":
    case "kbd_size_down":
    case "kbd_size_up":
    case "cycle_editor_font":
    case "editor_size_down":
    case "editor_size_up":
    case "dwell_faster":
    case "dwell_slower":
    case "cycle_hl_theme":
    case "cycle_hl_size":
    case "toggle_session_label":
    case "cycle_voice": {
      const fontIds = FONT_OPTIONS.map((f) => f.id);
      const opts = { rebuildScanGrid: false };
      if (item.cmd === "cycle_app_theme") {
        const nextTheme = cycleOption(settings.appTheme, Object.keys(APP_THEMES));
        updateSettings({ appTheme: nextTheme }, opts);
      } else if (item.cmd === "toggle_write_layout") {
        const nextLayout = settings.writeLayout === "alphabetical" ? "frequency" : "alphabetical";
        updateSettings({ writeLayout: nextLayout }, opts);
      } else if (item.cmd === "toggle_board_mode") {
        const nextBoard = settings.boardMode === "simple" ? "full" : "simple";
        updateSettings({ boardMode: nextBoard }, opts);
      } else if (item.cmd === "toggle_sound_feedback") {
        updateSettings({ soundFeedback: !settings.soundFeedback }, opts);
      } else if (item.cmd === "toggle_auto_speak") {
        updateSettings({ autoSpeakWord: !settings.autoSpeakWord }, opts);
      } else if (item.cmd === "toggle_gemini") {
        const nextGemini = !settings.geminiEnabled;
        updateSettings({ geminiEnabled: nextGemini }, opts);
        if (!nextGemini) {
          cancelPendingGemini();
          setAiBadgeVisible(false);
        }
      } else if (item.cmd === "cycle_kbd_font") {
        updateSettings({ kbdFont: cycleOption(settings.kbdFont, fontIds) }, opts);
      } else if (item.cmd === "kbd_size_down") {
        updateSettings({ kbdFontSize: Math.max(18, settings.kbdFontSize - 2) }, opts);
      } else if (item.cmd === "kbd_size_up") {
        updateSettings({ kbdFontSize: Math.min(44, settings.kbdFontSize + 2) }, opts);
      } else if (item.cmd === "cycle_editor_font") {
        updateSettings({ editorFont: cycleOption(settings.editorFont, fontIds) }, opts);
      } else if (item.cmd === "editor_size_down") {
        updateSettings({ editorFontSize: Math.max(18, settings.editorFontSize - 2) }, opts);
      } else if (item.cmd === "editor_size_up") {
        updateSettings({ editorFontSize: Math.min(48, settings.editorFontSize + 2) }, opts);
      } else if (item.cmd === "dwell_faster") {
        const nextDwell = computePatientStepDwell(
          settings.dwellMs,
          "faster",
          settings.patientMinDwell ?? 800,
          settings.patientMaxDwell ?? 2500
        );
        logger.log("dwell_changed", { dwellMs: nextDwell, note: `settings_from=${settings.dwellMs}` });
        updateSettings({ dwellMs: nextDwell }, opts);
      } else if (item.cmd === "dwell_slower") {
        const nextDwell = computePatientStepDwell(
          settings.dwellMs,
          "slower",
          settings.patientMinDwell ?? 800,
          settings.patientMaxDwell ?? 2500
        );
        logger.log("dwell_changed", { dwellMs: nextDwell, note: `settings_from=${settings.dwellMs}` });
        updateSettings({ dwellMs: nextDwell }, opts);
      } else if (item.cmd === "cycle_hl_theme") {
        updateSettings({ highlightTheme: cycleOption(settings.highlightTheme, Object.keys(HIGHLIGHT_THEMES)) }, opts);
      } else if (item.cmd === "cycle_hl_size") {
        updateSettings({ highlightSize: cycleOption(settings.highlightSize, ["normal", "thick", "extra"]) }, opts);
      } else if (item.cmd === "toggle_session_label") {
        updateSettings({ sessionLabel: settings.sessionLabel === "hand" ? "foot" : "hand" }, opts);
      } else if (item.cmd === "cycle_voice") {
        const voices = tts.getStatusSummary().banglaVoices;
        if (voices.length === 0) {
          showFeedback("এই ডিভাইসে কোনো বাংলা ভয়েস ইনস্টল করা নেই।", true);
        } else {
          const uris = ["", ...voices.map((v) => v.voiceURI)];
          updateSettings({ voiceURI: cycleOption(settings.voiceURI || "", uris) }, opts);
        }
      }
      if (currentTab === "settings") {
        const rows = buildSettingsRows({
          settings,
          adaptiveEnabled: adaptive.enabled,
          hasBaseline: Boolean(settings.baseline),
          voiceSummary: tts.getStatusSummary(),
        });
        if (meta.fromCaregiverClick) {
          const built = renderPatientSettingsDOM();
          tabGrid = built.grid;
          tabScanner?.setRows(built.rows);
        } else {
          syncPatientSettingsDOM();
          pendingTabRebuild = true;
          tabScanner?.setRows(rows);
        }
      }
      return "continue";
    }

    case "test_voice": {
      const res = tts.speak("সহায় বাংলা যোগাযোগ সহায়ক পরীক্ষা");
      if (!res.ok) {
        showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
      } else {
        showFeedback("বাংলা ভয়েস পরীক্ষা চলছে…", false, { icon: "volume" });
      }
      return "continue";
    }

    case "test_switch": {
      switchTestCount++;
      if (dom.switchTestBadge) {
        dom.switchTestBadge.textContent = `সুইচ পরীক্ষা: ${toBnDigits(switchTestCount)} বার ✓`;
      }
      showFeedback(`সুইচ কাজ করছে! (${toBnDigits(switchTestCount)} বার পরীক্ষিত)`, false, { icon: "check" });
      return "continue";
    }

    case "reset_dwell": {
      const prevDwell = writeScanner.dwell;
      writeScanner.setDwell(1000);
      settings = saveSettings({ ...settings, dwellMs: 1000 });
      logger.log("dwell_changed", { dwellMs: 1000, note: `manual_reset_from=${prevDwell}` });
      applyVisualSettings(settings);
      scheduleCloudSettingsPush();
      updateLogCount();
      showFeedback("স্ক্যান গতি ১.০ সেকেন্ডে (১০০০ ms) রিসেট হয়েছে।");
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
      lastWriteWordPrev = "";
      renderEditor();
      refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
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
  tabScanner?.stop();
  dom.bannerPaused.classList.add("is-hidden");
  dom.bannerAsleep.classList.add("is-hidden");
  document.querySelectorAll(".overlay-sleep-note").forEach((n) => n.remove());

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
  } else if (currentTab !== "write" && tabScanner && !caregiverMode) {
    tabScanner.start();
  }
}

function buildActiveTabView(tabId) {
  let rows = [];
  if (tabId === "phrases") {
    const built = renderPhraseBoardDOM();
    tabGrid = built.grid;
    rows = built.rows;
  } else if (tabId === "settings") {
    preloadFirebase();
    syncSettingsControls();
    populateVoiceSelect();
    const built = renderPatientSettingsDOM();
    tabGrid = built.grid;
    rows = built.rows;
  } else if (tabId === "help") {
    rows = buildHelpRows();
    tabGrid = renderGrid(dom.helpScanRows, rows, { rowClass: "scan-row--recovery" });
  } else if (tabId === "practice") {
    populatePracticeControls();
    practiceSuggestions =
      practiceMode === "frequency_prediction"
        ? suggestLocal(
            practiceEditor.getPrefix(),
            practiceEditor.getPrevWord(),
            lexicon.words,
            lexicon.bigram,
            5
          )
        : [];
    const signPreview = practiceEditor.getSignPreviewState();
    lastPracticeSig = getPracticeStructSignature(signPreview);
    dom.practiceKeyboardRows?.closest(".keyboard-panel")?.classList.toggle(
      "has-smart-kar",
      Boolean(signPreview.canAttachSign && signPreview.signBase)
    );
    rows = buildPracticeRows({
      page: practicePage,
      suggestions: practiceSuggestions,
      layoutMode: practiceMode,
      signPreview,
    });
    tabGrid = renderGrid(dom.practiceKeyboardRows, rows, {
      isWrite: true,
      signPreview,
    });
    if (tabGrid.rowEls[0] && rows[0].length === 0) {
      tabGrid.rowEls[0].textContent =
        practiceMode === "frequency_prediction"
          ? "এই অংশের জন্য শব্দ পরামর্শ নেই"
          : "এই মূল্যায়ন মোডে শব্দ পরামর্শ বন্ধ (A/B তুলনা)";
    }
    renderPracticeDisplay();
  } else {
    const viewEl = dom.views[tabId];
    const backBtn = viewEl?.querySelector(".js-back-to-write");
    if (backBtn) {
      tabGrid = { rowEls: [backBtn.parentElement], cellEls: [[backBtn]] };
      rows = [[{ kind: "cmd", cmd: "navigate", target: "write", display: "লিখুন পাতায় ফিরুন" }]];
    }
  }
  pendingTabRebuild = false;
  return rows;
}

function switchTab(tabId) {
  currentTab = tabId;
  dom.tabs.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.tab === tabId);
  });
  Object.entries(dom.views).forEach(([id, el]) => {
    el.classList.toggle("is-active", id === tabId);
  });

  if (tabScanner) {
    tabScanner.destroy();
    tabScanner = null;
  }
  pendingTabRebuild = false;
  suppressScanScroll = tabId === "settings";

  if (tabId === "write") {
    logger.setLayoutMode("frequency_prediction");
    logger.setTargetSentence("");
    if (!caregiverMode && !activeOverlay) {
      writeScanner.start();
    }
  } else {
    if (tabId === "practice") {
      logger.setLayoutMode(practiceMode);
      logger.setTargetSentence(getCurrentTargetSentence());
    } else {
      logger.setTargetSentence("");
    }
    writeScanner.stop();
    dom.bannerPaused.classList.add("is-hidden");
    dom.bannerAsleep.classList.add("is-hidden");

    const rows = buildActiveTabView(tabId);
    if (rows.length > 0) {
      tabScanner = new Scanner({
        rows,
        ui: createScannerUI(() => tabGrid),
        onSelect: handleSelectItem,
        onBeforeStart: () => {
          if (pendingTabRebuild) {
            const refreshedRows = buildActiveTabView(currentTab);
            tabScanner?.setRows(refreshedRows);
          }
        },
        dwell: settings.dwellMs,
        settleMs: 250,
        logger,
      });
      if (!caregiverMode && !activeOverlay) tabScanner.start();
    }
  }
}

function setCaregiverMode(enabled) {
  caregiverMode = Boolean(enabled);
  document.body.dataset.mode = caregiverMode ? "caregiver" : "switch";
  dom.btnCaregiverToggle.classList.toggle("is-caregiver-on", caregiverMode);
  dom.btnCaregiverToggle.setAttribute("aria-pressed", String(caregiverMode));
  dom.btnCaregiverToggle.title = caregiverMode
    ? "পরিচর্যাকারী মোড চালু আছে — এক-সুইচ মোডে ফিরতে ক্লিক করুন"
    : "মাউস/টাচ দিয়ে পরিচর্যাকারী মোড চালু বা বন্ধ করুন";
  dom.bannerCaregiver.classList.toggle("is-hidden", !caregiverMode);
  if (dom.scanStateLabel) {
    dom.scanStateLabel.textContent = caregiverMode ? "পরিচর্যাকারী মোড, স্ক্যান বন্ধ" : "স্ক্যান চলছে";
  }
  if (dom.v2StatusDot) {
    dom.v2StatusDot.dataset.state = caregiverMode ? "caregiver" : "scan";
  }

  if (currentTab === "phrases") {
    renderCaregiverPhraseEditor();
  }

  if (caregiverMode) {
    writeScanner.pause();
    overlayScanner?.pause();
    tabScanner?.pause();
    dom.bannerPaused.classList.add("is-hidden");
    dom.bannerAsleep.classList.add("is-hidden");
  } else {
    if (activeOverlay && overlayScanner) {
      overlayScanner.start();
    } else if (currentTab === "write") {
      writeScanner.start();
    } else if (tabScanner) {
      tabScanner.start();
    }
  }
}

function getActiveScanner() {
  if (activeOverlay && overlayScanner) return overlayScanner;
  if (currentTab === "write") return writeScanner;
  if (tabScanner) return tabScanner;
  return null;
}

function isMobileNoticeVisible() {
  if (document.body.classList.contains("mobile-notice-dismissed")) return false;
  return window.matchMedia?.("(max-width: 640px) and (orientation: portrait)")?.matches || false;
}

function dismissMobileNotice() {
  document.body.classList.add("mobile-notice-dismissed");
  try {
    sessionStorage.setItem("sahay_mobile_ok", "1");
  } catch {}
  if (!caregiverMode && !activeOverlay) {
    getActiveScanner()?.resume();
  }
}

function isWelcomeGuideVisible() {
  return Boolean(
    dom.overlayWelcomeGuide && !dom.overlayWelcomeGuide.classList.contains("is-hidden")
  );
}

function dismissWelcomeGuide({ resume = true } = {}) {
  dom.overlayWelcomeGuide?.classList.add("is-hidden");
  try {
    localStorage.setItem("sahay_guide_seen_v1", "1");
  } catch {}
  if (resume && !caregiverMode && !activeOverlay && !isMobileNoticeVisible()) {
    getActiveScanner()?.resume();
  }
}

function openWelcomeGuide() {
  dom.overlayWelcomeGuide?.classList.remove("is-hidden");
  writeScanner.pause("welcome_guide");
  tabScanner?.pause("welcome_guide");
}

function switchCaregiverTab(tabKey) {
  dom.cgTabs.forEach((btn) => {
    const active = btn.dataset.cgTab === tabKey;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  dom.cgPanels.forEach((panel) => {
    panel.classList.toggle("is-active", panel.dataset.cgPanel === tabKey);
  });
}

// Global USB HID keyboard listener (Section 6.5)
window.addEventListener("keydown", (e) => {
  const inField = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
  if (inField) return;

  if (e.code === "Escape" && isWelcomeGuideVisible()) {
    e.preventDefault();
    dismissWelcomeGuide();
    return;
  }

  if (e.code === "Escape" && activeOverlay) {
    e.preventDefault();
    closeOverlay({ resumeWrite: true });
    return;
  }

  if (document.body.dataset.mode === "caregiver") return;

  if (isMobileNoticeVisible()) {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (!e.repeat) dismissMobileNotice();
    }
    return;
  }

  if (isWelcomeGuideVisible()) {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (!e.repeat) dismissWelcomeGuide();
    }
    return;
  }

  if (e.code === "Space") {
    e.preventDefault(); // Always prevent page scroll, even on key repeat
    if (e.repeat) return;
    document.querySelectorAll(".overlay-sleep-note").forEach((n) => n.remove());
    const sc = getActiveScanner();
    if (sc) {
      if (currentTab === "practice" && !activeOverlay && !sc.paused && !sc.asleep && !sc.settling) {
        if (practiceTrial.startedAt === null) practiceTrial.startedAt = Date.now();
        practiceTrial.physicalPresses++;
      }
      if (!sc.settling) playSwitchSound(true);
      sc.onSwitch();
      if (currentTab === "practice" && !activeOverlay) renderPracticeDisplay();
      updateLogCount();
    }
  } else if (e.code === "Backspace") {
    if (activeOverlay) return;
    if (currentTab !== "write" && currentTab !== "practice") return;
    e.preventDefault();
    if (e.repeat) return;
    const sc = getActiveScanner();
    const scanningRow0 = sc && (sc.r === 0 || (sc.state === "COL" && sc.r === 0));
    const canSyncRow0 = !scanningRow0;
    if (currentTab === "practice") {
      practiceEditor.backspace();
      renderPracticeDisplay();
      refreshPracticeSuggestions({
        immediateRow0: canSyncRow0,
        immediateGrid: sc && !sc.paused && !sc.asleep ? "restart" : true,
      });
    } else {
      editor.backspace();
      renderEditor();
      refreshSuggestions({ immediateRow0: canSyncRow0, immediateGrid: sc && !sc.paused && !sc.asleep ? "restart" : true });
    }
    updateLogCount();
  }
});

// Focus & visibility safety (Section 6.5)
window.addEventListener("blur", () => {
  if (caregiverMode) return;
  getActiveScanner()?.pause("window_blur");
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    flushPendingNgramsNow();
    if (!caregiverMode) {
      getActiveScanner()?.pause("tab_hidden");
    }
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
    btn.blur();
  });
});

document.querySelectorAll(".js-back-to-write").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchTab("write");
    btn.blur();
  });
});

// Caregiver Phrase Editor controls
dom.btnAddPhrase?.addEventListener("click", () => {
  const txt = dom.inputNewPhrase.value.trim();
  if (!txt) return;
  phraseCategories = savePhrases(addPhraseToCategory(phraseCategories, activePhraseCatId, txt));
  scheduleCloudPhrasesPush();
  dom.inputNewPhrase.value = "";
  const built = renderPhraseBoardDOM();
  tabGrid = built.grid;
  tabScanner?.setRows(built.rows);
  showFeedback(`নতুন ফ্রেজ যোগ হয়েছে: "${txt}"`);
});

dom.btnResetPhrases?.addEventListener("click", async () => {
  if (!window.confirm("সব পরিবর্তিত ফ্রেজ মুছে ডিফল্ট ফ্রেজ ফিরিয়ে আনতে চান?")) {
    dom.btnResetPhrases.blur();
    return;
  }
  try {
    phraseCategories = await resetDefaultPhrases();
    scheduleCloudPhrasesPush();
    const built = renderPhraseBoardDOM();
    tabGrid = built.grid;
    tabScanner?.setRows(built.rows);
    showFeedback("ফ্রেজ বোর্ড ডিফল্ট অবস্থায় ফিরিয়ে আনা হয়েছে।");
  } catch (err) {
    console.error("Reset phrases error:", err);
    showFeedback("ডিফল্ট ফ্রেজ ফিরিয়ে আনতে সমস্যা হয়েছে।", true);
  }
  dom.btnResetPhrases.blur();
});

dom.btnFeedbackUndo?.addEventListener("click", () => {
  if (typeof pendingFeedbackUndo === "function") {
    const fn = pendingFeedbackUndo;
    pendingFeedbackUndo = null;
    clearTimeout(feedbackTimer);
    dom.btnFeedbackUndo.classList.add("is-hidden");
    fn();
  }
  dom.btnFeedbackUndo.blur();
});

// Direct Settings controls (immediate save + blur so Space stays dedicated to switch)
function bindSettingControl(el, getPatch) {
  if (!el) return;
  el.addEventListener("change", () => {
    updateSettings(getPatch(el), { rebuildScanGrid: true });
    if (!caregiverMode) el.blur();
  });
  if (el.type === "range") {
    el.addEventListener("input", () => {
      updateSettings(getPatch(el), { rebuildScanGrid: false });
    });
  }
}

bindSettingControl(dom.setAppTheme, (el) => ({ appTheme: el.value }));
bindSettingControl(dom.setWriteLayout, (el) => ({ writeLayout: el.value }));
bindSettingControl(dom.setBoardMode, (el) => ({ boardMode: el.value }));
bindSettingControl(dom.setSoundFeedback, (el) => ({ soundFeedback: el.value === "true" }));
bindSettingControl(dom.setAutoSpeak, (el) => ({ autoSpeakWord: el.value === "true" }));
bindSettingControl(dom.setGeminiEnabled, (el) => ({ geminiEnabled: el.value === "true" }));
bindSettingControl(dom.setKbdFont, (el) => ({ kbdFont: el.value }));
bindSettingControl(dom.setKbdSize, (el) => ({ kbdFontSize: Number(el.value) }));
bindSettingControl(dom.setEditorFont, (el) => ({ editorFont: el.value }));
bindSettingControl(dom.setEditorSize, (el) => ({ editorFontSize: Number(el.value) }));
bindSettingControl(dom.setDwell, (el) => ({ dwellMs: Number(el.value) }));
bindSettingControl(dom.setMinDwell, (el) => ({ patientMinDwell: Number(el.value) }));
bindSettingControl(dom.setMaxDwell, (el) => ({ patientMaxDwell: Number(el.value) }));

// Caregiver Settings Tabs & Ready Presets
dom.cgTabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    switchCaregiverTab(btn.dataset.cgTab);
    if (btn.dataset.cgTab === "account") preloadFirebase();
    btn.blur();
  });
});

document.querySelectorAll(".btn-preset").forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = SETTINGS_PRESETS[btn.dataset.preset];
    if (!preset) return;
    updateSettings({ ...preset.patch }, { rebuildScanGrid: true });
    showFeedback(`✓ “${preset.label}” প্রিসেট চালু হয়েছে।`);
    btn.blur();
  });
});

dom.btnCgAdaptive?.addEventListener("click", () => {
  openOverlay("adaptive");
  dom.btnCgAdaptive.blur();
});

dom.btnCgTestSwitch?.addEventListener("click", () => {
  switchTestCount++;
  if (dom.switchTestBadge) {
    dom.switchTestBadge.textContent = `সুইচ পরীক্ষা: ${toBnDigits(switchTestCount)} বার ✓`;
  }
  showFeedback(`✓ সুইচ কাজ করছে! (${toBnDigits(switchTestCount)} বার পরীক্ষিত)`);
  dom.btnCgTestSwitch.blur();
});

dom.btnCgTestVoice?.addEventListener("click", () => {
  const res = tts.speak("সহায় বাংলা যোগাযোগ সহায়ক পরীক্ষা");
  if (!res.ok) {
    showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
  } else {
    showFeedback("বাংলা ভয়েস পরীক্ষা চলছে…");
  }
  dom.btnCgTestVoice.blur();
});

dom.btnReplayGuide?.addEventListener("click", () => {
  openWelcomeGuide();
  dom.btnReplayGuide.blur();
});

dom.btnGuideStart?.addEventListener("click", () => {
  dismissWelcomeGuide();
  dom.btnGuideStart.blur();
});

dom.btnGuideSkip?.addEventListener("click", () => {
  dismissWelcomeGuide();
  dom.btnGuideSkip.blur();
});
bindSettingControl(dom.setHlTheme, (el) => ({ highlightTheme: el.value }));
bindSettingControl(dom.setHlSize, (el) => ({ highlightSize: el.value }));
bindSettingControl(dom.setSessionLabel, (el) => ({ sessionLabel: el.value }));
bindSettingControl(dom.setVoice, (el) => ({ voiceURI: el.value }));

// Practice pointer controls
dom.practiceModeSelect?.addEventListener("change", () => {
  practiceMode = dom.practiceModeSelect.value;
  resetPracticeTrial();
  const rows = buildActiveTabView("practice");
  tabScanner?.setRows(rows);
  if (!caregiverMode) tabScanner?.start();
  dom.practiceModeSelect.blur();
});

dom.practiceSentenceSelect?.addEventListener("change", () => {
  practiceSentenceIdx = Number(dom.practiceSentenceSelect.value) || 0;
  resetPracticeTrial();
  refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: true });
  if (!caregiverMode) tabScanner?.start();
  dom.practiceSentenceSelect.blur();
});

dom.btnPracticeReset?.addEventListener("click", () => {
  resetPracticeTrial();
  refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: true });
  if (!caregiverMode) tabScanner?.start();
  dom.btnPracticeReset.blur();
});

dom.btnRunCoverage?.addEventListener("click", () => {
  const cov = verifySentenceCoverage(COVERAGE_20_SENTENCES, Editor);
  if (dom.practiceResultBanner && dom.practiceResultText) {
    dom.practiceResultText.textContent = cov.allSupported
      ? `✓ ২০-বাক্য কভারেজ পরীক্ষা সফল (${cov.sentenceCount}/${cov.sentenceCount})! মোট ${cov.totalInputs} কী-স্ট্রোকের মধ্যে পেজ ১-এ ${cov.page1Inputs}টি (${cov.page1SharePct}%) এবং পেজ ২-এ ${cov.page2Inputs}টি — কোনো অক্ষর বাদ পড়েনি।`
      : `⚠ কভারেজ ত্রুটি: বাদ পড়া অক্ষর ${cov.missingChars.length}টি`;
    dom.practiceResultBanner.classList.remove("is-hidden");
  }
  dom.btnRunCoverage.blur();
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
  const sc = getActiveScanner();
  if (sc && currentTab === "practice" && !activeOverlay && !sc.paused && !sc.asleep && !sc.settling) {
    if (practiceTrial.startedAt === null) practiceTrial.startedAt = Date.now();
    practiceTrial.physicalPresses++;
  }
  if (sc && !sc.settling) playSwitchSound(true);
  sc?.onSwitch();
  if (currentTab === "practice" && !activeOverlay) renderPracticeDisplay();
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

function updateFullscreenButton() {
  const isFs = Boolean(document.fullscreenElement);
  if (dom.btnFullscreen) {
    dom.btnFullscreen.classList.toggle("is-caregiver-on", isFs);
    dom.btnFullscreen.setAttribute("aria-label", isFs ? "পূর্ণ স্ক্রিন বন্ধ" : "পূর্ণ স্ক্রিন");
    dom.btnFullscreen.title = isFs ? "পূর্ণ স্ক্রিন বন্ধ করুন" : "পূর্ণ স্ক্রিন (Fullscreen) চালু করুন";
  }
  if (dom.btnFullscreenSettings) {
    dom.btnFullscreenSettings.classList.add("inline-icon-text");
    setInlineIconLabel(
      dom.btnFullscreenSettings,
      "fullscreen",
      isFs ? "পূর্ণ স্ক্রিন বন্ধ" : "পূর্ণ স্ক্রিন",
      14
    );
    dom.btnFullscreenSettings.classList.toggle("is-caregiver-on", isFs);
  }
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch {
    showFeedback("এই ব্রাউজারে পূর্ণ স্ক্রিন চালু করা যায়নি।", true);
  }
  updateFullscreenButton();
}

dom.btnFullscreen?.addEventListener("click", async () => {
  await toggleFullscreen();
  dom.btnFullscreen.blur();
});

dom.btnFullscreenSettings?.addEventListener("click", async () => {
  await toggleFullscreen();
  dom.btnFullscreenSettings.blur();
});

document.addEventListener("fullscreenchange", updateFullscreenButton);

function triggerCsvDownload() {
  const csv = logger.toCSV();
  downloadBlob(
    new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    `sahay-log-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.csv`
  );
  showFeedback(`CSV লগ ডাউনলোড হয়েছে (${toBnDigits(logger.getEvents().length)} টি ইভেন্ট)।`);
}

dom.btnExportCsv?.addEventListener("click", () => {
  triggerCsvDownload();
  dom.btnExportCsv.blur();
});

dom.btnExportCsvToolbar?.addEventListener("click", () => {
  triggerCsvDownload();
  dom.btnExportCsvToolbar.blur();
});

// Track manual pointer/touch scrolling so auto-scan never fights the caregiver
window.addEventListener("wheel", () => { lastUserScrollAt = Date.now(); }, { passive: true });
window.addEventListener("touchmove", () => { lastUserScrollAt = Date.now(); }, { passive: true });

// Caregiver Account & Sync buttons (pointer-only, never disturb scanning)
dom.btnAuthHeader?.addEventListener("pointerenter", () => preloadFirebase(), { passive: true });
dom.btnAuthHeader?.addEventListener("focus", () => preloadFirebase(), { passive: true });
dom.btnGoogleLogin?.addEventListener("pointerenter", () => preloadFirebase(), { passive: true });
dom.btnGoogleLogin?.addEventListener("focus", () => preloadFirebase(), { passive: true });

dom.btnAuthHeader?.addEventListener("click", () => {
  preloadFirebase();
  closeOverlay({ resumeWrite: false });
  switchTab("settings");
  switchCaregiverTab("account");
  if (!caregiverMode) {
    setCaregiverMode(true);
  }
  dom.btnAuthHeader.blur();
});

dom.btnGoogleLogin?.addEventListener("click", () => {
  dom.btnGoogleLogin.disabled = true;
  // Keep signInWithGoogle() called synchronously inside click handler so Chrome keeps user gesture!
  signInWithGoogle()
    .then(async (res) => {
      if (res?.redirected) {
        updateAccountUI("Google লগইন পেজে নেওয়া হচ্ছে…");
        return;
      }
      if (res?.user) {
        await syncAfterLogin(res.user);
      }
    })
    .catch((err) => {
      const msg = formatFirebaseErrorBn(err);
      const isCancel = String(err?.code || "").includes("popup-closed-by-user");
      // Single calm inline message inside Account card (no duplicate screaming red banner!)
      updateAccountUI(msg, !isCancel);
    })
    .finally(() => {
      dom.btnGoogleLogin.disabled = false;
      dom.btnGoogleLogin.blur();
    });
});

dom.btnCloudSync?.addEventListener("click", async () => {
  if (!currentUser) return;
  dom.btnCloudSync.disabled = true;
  try {
    await flushPendingNgramsNow();
    await syncAfterLogin(currentUser);
  } finally {
    dom.btnCloudSync.disabled = false;
    dom.btnCloudSync.blur();
  }
});

dom.btnGoogleLogout?.addEventListener("click", async () => {
  await flushPendingNgramsNow();
  await signOutAccount();
  currentUser = null;
  updateAccountUI();
  showFeedback("লগআউট সম্পন্ন — এখন অতিথি মোডে (স্থানীয়ভাবে) চলছে।");
  dom.btnGoogleLogout.blur();
});

// Boot Phase 4 (load lexicon and phrases before starting scanner; Firebase stays lazy)
async function initApp() {
  applyVisualSettings(settings);
  updateAccountUI();
  updateTtsStatus(tts.state);
  populateVoiceSelect();
  renderEditor();
  const loadFailed = [];
  if (dom.scanStateLabel) dom.scanStateLabel.textContent = "শব্দভান্ডার লোড হচ্ছে…";
  try {
    const [loadedLexicon, loadedPhrases] = await Promise.all([
      loadLexicon().catch((err) => {
        console.warn("Lexicon load fallback:", err);
        loadFailed.push("শব্দ পরামর্শ");
        return { words: [], bigram: {} };
      }),
      loadPhrases().catch((err) => {
        console.warn("Phrases load fallback:", err);
        loadFailed.push("ফ্রেজ তালিকা");
        return [];
      }),
    ]);
    lexicon = loadedLexicon;
    phraseCategories = loadedPhrases;
  } catch (err) {
    console.warn("Init fallback:", err);
    loadFailed.push("ডেটা");
  }
  currentSuggestions = suggestLocal(
    editor.getPrefix(),
    editor.getPrevWord(),
    lexicon.words,
    lexicon.bigram,
    10,
    personalModel
  );
  let guideSeen = false;
  try {
    guideSeen = localStorage.getItem("sahay_guide_seen_v1") === "1";
  } catch {}
  const showGuide = !guideSeen && !isMobileNoticeVisible();
  const startScan = !isMobileNoticeVisible() && !showGuide;
  rebuildWriteKeyboard({ restart: startScan });
  if (!startScan) {
    writeScanner.pause(showGuide ? "welcome_guide" : "mobile_notice");
  }
  if (showGuide) {
    openWelcomeGuide();
  }
  if (loadFailed.length > 0) {
    showFeedback(`${loadFailed.join(" ও ")} লোড হয়নি — ইন্টারনেট বা রিফ্রেশ করে আবার চেষ্টা করুন।`, true, {
      durationMs: 6000,
      icon: "alert",
    });
  }
  updateLogCount();

  // Register update-safe offline PWA service worker
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // Handle redirect fallback completion or restore previous Google session non-blockingly
  checkRedirectLoginResult()
    .then((redirectUser) => {
      if (redirectUser) syncAfterLogin(redirectUser);
    })
    .catch((err) => {
      updateAccountUI(formatFirebaseErrorBn(err), true);
    });

  subscribeAuthIfHinted((user) => {
    if (user && (!currentUser || currentUser.uid !== user.uid)) {
      syncAfterLogin(user);
    } else if (!user && currentUser) {
      currentUser = null;
      updateAccountUI();
    }
  });
}

// Calm portrait-phone guidance (never blocks patients who only have a phone)
(function initMobileNotice() {
  const btnContinue = document.getElementById("btn-mobile-continue");
  const btnCopy = document.getElementById("btn-mobile-copy-link");
  try {
    if (sessionStorage.getItem("sahay_mobile_ok") === "1") {
      document.body.classList.add("mobile-notice-dismissed");
    }
  } catch {}
  btnContinue?.addEventListener("click", () => {
    dismissMobileNotice();
    btnContinue.blur();
  });
  btnCopy?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setInlineIconLabel(btnCopy, "check", "লিংক কপি হয়েছে", 15);
    } catch {
      btnCopy.textContent = "লিংক কপি করা যায়নি";
    }
    setTimeout(() => {
      setInlineIconLabel(btnCopy, "link", "লিংক কপি করুন", 15);
    }, 2200);
    btnCopy.blur();
  });
  window.addEventListener("resize", () => {
    if (!isMobileNoticeVisible() && !caregiverMode && !activeOverlay) {
      const sc = getActiveScanner();
      if (sc?.paused) sc.resume();
    }
  });
})();

initApp();
