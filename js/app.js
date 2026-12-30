/**
 * Sahay Main Application Controller (Modularized Step 7)
 * Connects global Space/Backspace listener, focus safety, Write/Practice/Phrases/Settings/Help,
 * reserved 2-page Smart Kar Row, universal Emergency Call, overlays, TTS, Predictor,
 * Personal Bigram Sync, Gemini AI (opt-in), Adaptive Speed, PDF/DOCX/CSV, and Logger.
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
  buildMoreActionsRows,
  buildPainLocationRows,
  buildPainLevelRows,
  buildPainCancelRows,
  buildClearConfirmRows,
  buildFormatMenuRows,
  buildAdaptiveMenuRows,
  buildPhraseBoardRows,
  SETTINGS_PRESETS,
  buildHelpRows,
  buildPracticeRows,
} from "./layout.js";
import {
  COVERAGE_20_SENTENCES,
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
  createEmptyModel,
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
  hasAuthSessionHint,
  loadCachedAuthProfile,
  saveCachedAuthProfile,
  clearCachedAuthProfile,
  resolveCurrentAuthUser,
  checkRedirectLoginResult,
  subscribeAuthIfHinted,
  signInWithGoogle,
  signOutAccount,
  pullUserCloudData,
  pushUserSettings,
  pushUserPhrases,
  pushUserTelegramCode,
  clearUserTelegramCode,
  flushNgramDeltas,
  clearUserCloudData,
  formatFirebaseErrorBn,
} from "./firebase_sync.js";
import {
  loadUsageData,
  recordUsageWord,
  recordUsagePhrase,
  getTimeAwareTopPhrases,
  clearUsageData,
} from "./usage.js";
import {
  buildCleanBodyMapSvgMarkup,
  highlightBodyPart,
  highlightBodyParts,
  formatPainSentence,
  getPainPartLabel,
  getPainPartLocative,
  getPainLevelLabel,
  loadPainLog,
  appendPainLogEntry,
  clearPainLog,
} from "./bodymap.js";
import {
  loadTelegramCode,
  saveTelegramCode,
  clearTelegramCode,
  sendPhoneCall,
} from "./call_client.js";
import { BanglaTTS } from "./tts.js";
import { AdaptiveController } from "./adaptive.js";
import { buildDocxBlob } from "./export_docx.js";
import { buildPdfBlob } from "./export_pdf.js";
import { createSvgIcon } from "./icons.js";
import {
  setInlineIconLabel,
  updateDynamicSignKeys,
  createKeyButton,
  renderGrid,
  renderInlineNavRow,
} from "./ui/render.js";
import {
  renderPatientSettingsDOM,
  syncPatientSettingsDOM,
  populateVoiceSelect,
  syncCaregiverControls,
} from "./ui/settings_view.js";
import {
  renderPhraseBoardDOM,
  renderCaregiverPhraseEditor,
} from "./ui/phrases_view.js";

const PAGE_TITLES = {
  write: "লিখুন",
  phrases: "ফ্রেজ",
  practice: "অনুশীলন",
  settings: "সেটিংস",
  help: "সাহায্য",
};

let settings = loadSettings();
const logger = new Logger({
  sessionLabel: settings.sessionLabel,
  layoutMode: "frequency_prediction",
});

let currentTab = "write";
let writePage = 1;
let writeKarPage = 0;
let practicePage = 1;
let practiceKarPage = 0;
let caregiverMode = false;
let activeOverlay = null; // null | "menu" | "more" | "pain" | "confirm" | "format" | "adaptive"
let overlayScanner = null;
let tabScanner = null;
let tabGrid = { rowEls: [], cellEls: [] };
let writeGrid = { rowEls: [], cellEls: [] };
let overlayGrid = { rowEls: [], cellEls: [] };
let feedbackTimer = null;
let quickFlashTimer = null;
let flashBlocking = false;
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
let pendingFeedbackUndo = null;
let lastDeletedPhraseBackup = null;

// Per-user sequence learning, Cloud Sync & Gemini AI state
let personalModel = loadPersonalModel();
let pendingNgramDelta = loadPendingDelta();
let currentUser = null;
let cachedAuthProfile = loadCachedAuthProfile();
let authRestoring = hasAuthSessionHint() || Boolean(cachedAuthProfile);
let cloudSyncTimer = null;
let settingsSyncTimer = null;
let phrasesSyncTimer = null;
let geminiAbortController = null;
const geminiCache = new Map();
const GEMINI_CACHE_TTL_MS = 10 * 60 * 1000;
const GEMINI_CLIENT_TIMEOUT_MS = 3500;
let lastWriteWordPrev = "";

let telegramCode = loadTelegramCode();
let painLog = loadPainLog();
let usageData = loadUsageData();
let sessionTopPhrases = [];
let painStep = "part"; // "part" | "level" | "countdown"
let selectedPainPart = "";
let pendingPainAlert = null; // { partId, levelId, sentence, isTestClick, timerId, intervalId, endsAt }

// Practice state
let practiceMode = "frequency_prediction";
let practiceSentenceIdx = 0;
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

const dom = {
  pageTitle: document.getElementById("page-title"),
  statusDot: document.getElementById("status-dot"),
  scanStateLabel: document.getElementById("scan-state-label"),
  statusDwell: document.getElementById("status-dwell"),
  statusTts: document.getElementById("status-tts"),
  statusSwitchLabel: document.getElementById("status-switch-label"),
  statusAdaptive: document.getElementById("status-adaptive"),
  authAnchor: document.getElementById("auth-anchor"),
  btnAuthHeader: document.getElementById("btn-auth-header"),
  accountPopover: document.getElementById("account-popover"),
  acctPopAvatar: document.getElementById("acct-pop-avatar"),
  acctPopName: document.getElementById("acct-pop-name"),
  acctPopEmail: document.getElementById("acct-pop-email"),
  acctPopStatus: document.getElementById("acct-pop-status"),
  btnPopSync: document.getElementById("btn-pop-sync"),
  btnPopSettings: document.getElementById("btn-pop-settings"),
  btnPopClear: document.getElementById("btn-pop-clear"),
  acctPopConfirm: document.getElementById("acct-pop-confirm"),
  btnPopClearCancel: document.getElementById("btn-pop-clear-cancel"),
  btnPopClearConfirm: document.getElementById("btn-pop-clear-confirm"),
  btnPopLogout: document.getElementById("btn-pop-logout"),
  btnFullscreen: document.getElementById("btn-fullscreen"),
  btnFullscreenSettings: document.getElementById("btn-fullscreen-settings"),
  callStatusPill: document.getElementById("call-status-pill"),
  btnCaregiverToggle: document.getElementById("btn-caregiver-toggle"),
  btnExitCaregiver: document.getElementById("btn-exit-caregiver"),
  btnResumeBanner: document.getElementById("btn-resume-banner"),
  btnWakeBanner: document.getElementById("btn-wake-banner"),
  btnSimSwitch: document.getElementById("btn-sim-switch"),
  tabs: [...document.querySelectorAll(".nav-tab")],
  views: {
    write: document.getElementById("view-write"),
    phrases: document.getElementById("view-phrases"),
    practice: document.getElementById("view-practice"),
    settings: document.getElementById("view-settings"),
    help: document.getElementById("view-help"),
  },
  bannerPaused: document.getElementById("banner-paused"),
  bannerAsleep: document.getElementById("banner-asleep"),
  bannerCaregiver: document.getElementById("banner-caregiver"),
  bannerFeedback: document.getElementById("banner-feedback"),
  feedbackIcon: document.getElementById("feedback-icon"),
  feedbackText: document.getElementById("feedback-text"),
  btnFeedbackUndo: document.getElementById("btn-feedback-undo"),
  quickReplyFlash: document.getElementById("quick-reply-flash"),
  // Write DOM
  editorOutput: document.getElementById("editor-output"),
  graphemeCount: document.getElementById("grapheme-count"),
  pillBold: document.getElementById("pill-bold"),
  pillItalic: document.getElementById("pill-italic"),
  pillUnderline: document.getElementById("pill-underline"),
  btnApplyLastWord: document.getElementById("btn-apply-lastword"),
  btnExportPdf: document.getElementById("btn-export-pdf"),
  btnExportDocx: document.getElementById("btn-export-docx"),
  btnExportCsvToolbar: document.getElementById("btn-export-csv-toolbar"),
  aiStatusBadge: document.getElementById("ai-status-badge"),
  kbdPageLabel: document.getElementById("kbd-page-label"),
  keyboardRows: document.getElementById("keyboard-rows"),
  // Phrases DOM
  phraseEmergencyRow: document.getElementById("phrase-emergency-row"),
  phraseFrequentWrap: document.getElementById("phrase-frequent-wrap"),
  phraseFrequentRow: document.getElementById("phrase-frequent-row"),
  phraseCatCol: document.getElementById("phrase-cat-col"),
  phraseTilesCol: document.getElementById("phrase-tiles-col"),
  phraseNavRow: document.getElementById("phrase-nav-row"),
  phraseSpeakStatus: document.getElementById("phrase-speak-status"),
  caregiverPhraseBox: document.getElementById("caregiver-phrase-box"),
  inputNewPhrase: document.getElementById("input-new-phrase"),
  btnAddPhrase: document.getElementById("btn-add-phrase"),
  btnResetPhrases: document.getElementById("btn-reset-phrases"),
  caregiverPhraseList: document.getElementById("caregiver-phrase-list"),
  // Practice DOM
  practiceModeSelect: document.getElementById("practice-mode-select"),
  practiceSentenceSelect: document.getElementById("practice-sentence-select"),
  btnRunCoverage: document.getElementById("btn-run-coverage"),
  practiceSentIdx: document.getElementById("practice-sent-idx"),
  practiceTargetText: document.getElementById("practice-target-text"),
  practiceTypedText: document.getElementById("practice-typed-text"),
  practiceMetricsBar: document.getElementById("practice-metrics-bar"),
  practiceResultBanner: document.getElementById("practice-result-banner"),
  practiceResultText: document.getElementById("practice-result-text"),
  practiceKeyboardRows: document.getElementById("practice-keyboard-rows"),
  // Settings DOM
  settingsScanRows: document.getElementById("settings-scan-rows"),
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
  setPainCancelSec: document.getElementById("set-pain-cancel-sec"),
  valPainCancelSec: document.getElementById("val-pain-cancel-sec"),
  setHlTheme: document.getElementById("set-hl-theme"),
  setHlSize: document.getElementById("set-hl-size"),
  setSessionLabel: document.getElementById("set-session-label"),
  setVoice: document.getElementById("set-voice"),
  setTimeAware: document.getElementById("set-time-aware"),
  btnClearUsage: document.getElementById("btn-clear-usage"),
  setGeminiEnabled: document.getElementById("set-gemini-enabled"),
  logCount: document.getElementById("log-count"),
  btnExportCsv: document.getElementById("btn-export-csv"),
  cgTabs: [...document.querySelectorAll(".cg-tab")],
  cgPanels: [...document.querySelectorAll(".cg-tab-panel")],
  btnCgAdaptive: document.getElementById("btn-cg-adaptive"),
  btnCgTestSwitch: document.getElementById("btn-cg-test-switch"),
  btnCgTestVoice: document.getElementById("btn-cg-test-voice"),
  accountAvatarLg: document.getElementById("account-avatar-lg"),
  accountStatusTitle: document.getElementById("account-status-title"),
  accountStatusDesc: document.getElementById("account-status-desc"),
  personalModelBadge: document.getElementById("personal-model-badge"),
  btnGoogleLogin: document.getElementById("btn-google-login"),
  btnCloudSync: document.getElementById("btn-cloud-sync"),
  btnGoogleLogout: document.getElementById("btn-google-logout"),
  btnClearMyData: document.getElementById("btn-clear-my-data"),
  cgClearConfirm: document.getElementById("cg-clear-confirm"),
  btnCgClearCancel: document.getElementById("btn-cg-clear-cancel"),
  btnCgClearConfirm: document.getElementById("btn-cg-clear-confirm"),
  inputTelegramCode: document.getElementById("input-telegram-code"),
  btnTelegramSave: document.getElementById("btn-telegram-save"),
  btnTelegramTest: document.getElementById("btn-telegram-test"),
  btnTelegramRemove: document.getElementById("btn-telegram-remove"),
  telegramStatusPill: document.getElementById("telegram-status-pill"),
  telegramFeedbackNote: document.getElementById("telegram-feedback-note"),
  // Help & Guide DOM
  helpScanRows: document.getElementById("help-scan-rows"),
  btnReplayGuide: document.getElementById("btn-replay-guide"),
  overlayWelcomeGuide: document.getElementById("overlay-welcome-guide"),
  btnGuideStart: document.getElementById("btn-guide-start"),
  btnGuideSkip: document.getElementById("btn-guide-skip"),
  // Overlays DOM
  overlayMenu: document.getElementById("overlay-menu"),
  menuRows: document.getElementById("menu-rows"),
  overlayMore: document.getElementById("overlay-more"),
  moreRows: document.getElementById("more-rows"),
  overlayPain: document.getElementById("overlay-pain"),
  painOverlayCard: document.getElementById("pain-overlay-card"),
  painOverlayTitle: document.getElementById("pain-overlay-title"),
  painStepBadge: document.getElementById("pain-step-badge"),
  painBodymapMount: document.getElementById("pain-bodymap-mount"),
  painCountdownPanel: document.getElementById("pain-countdown-panel"),
  painCountdownText: document.getElementById("pain-countdown-text"),
  painCountdownFill: document.getElementById("pain-countdown-fill"),
  painCountdownLabel: document.getElementById("pain-countdown-label"),
  painRows: document.getElementById("pain-rows"),
  painLogList: document.getElementById("pain-log-list"),
  btnClearPainLog: document.getElementById("btn-clear-pain-log"),
  overlayConfirm: document.getElementById("overlay-confirm"),
  confirmRows: document.getElementById("confirm-rows"),
  overlayFormat: document.getElementById("overlay-format"),
  formatRows: document.getElementById("format-rows"),
  formatPreviewLine: document.getElementById("format-preview-line"),
  overlayAdaptive: document.getElementById("overlay-adaptive"),
  adaptiveRows: document.getElementById("adaptive-rows"),
  adaptiveOverlayDesc: document.getElementById("adaptive-overlay-desc"),
};

function showFeedback(message, isWarning = false, { onUndo = null, durationMs = 2800, icon = "" } = {}) {
  clearTimeout(feedbackTimer);
  pendingFeedbackUndo = typeof onUndo === "function" ? onUndo : null;
  if (dom.feedbackIcon) {
    dom.feedbackIcon.innerHTML = "";
    const svg = icon ? createSvgIcon(icon, 18) : null;
    if (svg) {
      dom.feedbackIcon.appendChild(svg);
      dom.feedbackIcon.classList.remove("is-hidden");
    } else {
      dom.feedbackIcon.classList.add("is-hidden");
    }
  }
  dom.feedbackText.textContent = message;
  dom.btnFeedbackUndo?.classList.toggle("is-hidden", !pendingFeedbackUndo);
  dom.bannerFeedback.classList.remove("is-hidden", "is-warn");
  if (isWarning) dom.bannerFeedback.classList.add("is-warn");
  feedbackTimer = setTimeout(() => {
    pendingFeedbackUndo = null;
    dom.btnFeedbackUndo?.classList.add("is-hidden");
    dom.bannerFeedback.classList.add("is-hidden");
  }, durationMs);
}

function updateLogCount() {
  if (dom.logCount) dom.logCount.textContent = toBnDigits(logger.getEvents().length);
}

function setStatusUI(text, dotState = "scan") {
  if (dom.scanStateLabel) dom.scanStateLabel.textContent = text;
  if (dom.statusDot) dom.statusDot.dataset.state = dotState;
}

function updateTtsStatus(state) {
  if (!dom.statusTts) return;
  const info = tts.getStatusSummary();
  if (state === "speaking") {
    dom.statusTts.textContent = "কথা বলছে…";
  } else if (info.hasBanglaVoice) {
    const cleanName = (info.shortVoiceName || info.voiceName || "").replace(/\s*\([^)]*\)\s*/g, "").trim();
    dom.statusTts.textContent = `ভয়েস: ${cleanName || "বাংলা"}`;
  } else if (state === "loading") {
    dom.statusTts.textContent = "ভয়েস: খুঁজছে…";
  } else {
    dom.statusTts.textContent = "ভয়েস: নেই";
  }
}

const tts = new BanglaTTS({
  preferredVoiceURI: settings.voiceURI,
  onStateChange: (state, meta) => {
    updateTtsStatus(state);
    populateVoiceSelect(dom, tts, settings.voiceURI);
    if (state === "error" && meta?.error) {
      showFeedback("কথা বলতে সমস্যা হয়েছে।", true);
    }
  },
});

const adaptive = new AdaptiveController({
  enabled: settings.adaptiveEnabled,
  baseline: settings.baseline,
  onBaselineReady: (baseline) => {
    settings = saveSettings({ ...settings, baseline, baselineSelMs: baseline.baseSelMs });
    applyVisualSettings(settings);
    showFeedback("বেসলাইন সম্পন্ন। এখন স্বয়ংক্রিয় গতি চালু করা যাবে।", false, { icon: "check" });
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
    showFeedback(
      newDwell < oldDwell
        ? `গতি একটু বাড়ানো হলো (${toBnDigits((newDwell / 1000).toFixed(1))} সেকেন্ড)`
        : `গতি একটু সহজ করা হলো (${toBnDigits((newDwell / 1000).toFixed(1))} সেকেন্ড)`,
      false,
      { icon: newDwell < oldDwell ? "zap" : "clock" }
    );
  },
});

const editor = new Editor({
  onSelectionUndone: (ids, via) => {
    adaptive.markUndone(ids);
    logger.markSelectionUndone(ids);
    logger.log("undo", { dwellMs: writeScanner?.dwell ?? settings.dwellMs, note: `via=${via};ids=${ids.join(",")}` });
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
    logger.log("undo", { dwellMs: tabScanner?.dwell ?? settings.dwellMs, note: `practice_via=${via};ids=${ids.join(",")}` });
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
  } catch {}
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
  } catch {}
}

function maybeSpeakCompletedWord(word) {
  if (!settings.autoSpeakWord) return;
  const clean = normalizeBangla(word || "").trim();
  if (clean) tts.speak(clean);
}

function applyVisualSettings(s) {
  const root = document.documentElement;
  document.body.dataset.theme = s.appTheme || "day";
  document.body.dataset.hl = s.highlightTheme || "amber";
  const borderWidth = s.highlightSize === "extra" ? "6px" : s.highlightSize === "normal" ? "2px" : "4px";

  root.style.setProperty("--kbd-font", `'${s.kbdFont}', 'Nirmala UI', sans-serif`);
  root.style.setProperty("--kbd-size", `${s.kbdFontSize}px`);
  root.style.setProperty("--editor-font", `'${s.editorFont}', 'Nirmala UI', sans-serif`);
  root.style.setProperty("--editor-size", `${s.editorFontSize}px`);
  root.style.setProperty("--hl-border-width", borderWidth);

  if (dom.statusDwell) {
    dom.statusDwell.textContent = `গতি ${toBnDigits((s.dwellMs / 1000).toFixed(1))} সেকেন্ড`;
  }
  if (dom.statusSwitchLabel) {
    dom.statusSwitchLabel.textContent = `সেশন লেবেল: ${s.sessionLabel === "foot" ? "পা (সেটিংস)" : "হাত (সেটিংস)"}`;
  }
  updateAdaptiveStatusLabel();
  syncCaregiverControls(dom, s, personalModel);
}

function updateAdaptiveStatusLabel() {
  if (!dom.statusAdaptive) return;
  if (adaptive.calibrating) {
    dom.statusAdaptive.textContent = `স্বয়ংক্রিয় গতি: বেসলাইন (${toBnDigits(adaptive.calibrationSamples.length)}/১০)`;
  } else if (adaptive.enabled) {
    dom.statusAdaptive.textContent = `স্বয়ংক্রিয় গতি: চালু (${toBnDigits((settings.baselineSelMs / 1000).toFixed(1))} সে.)`;
  } else if (settings.baseline) {
    dom.statusAdaptive.textContent = "স্বয়ংক্রিয় গতি: বন্ধ (প্রস্তুত)";
  } else {
    dom.statusAdaptive.textContent = "স্বয়ংক্রিয় গতি: বন্ধ (বেসলাইন বাকি)";
  }
}

function updateSettings(patch, { rebuildScanGrid = false } = {}) {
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
    writeKarPage = 0;
    rebuildWriteKeyboard({ restart: false });
  }
  if (currentTab === "settings") {
    if (rebuildScanGrid) {
      const built = renderPatientSettingsDOM(dom.settingsScanRows, settings, onPatientSettingClick);
      tabGrid = built.grid;
      tabScanner?.setRows(built.rows);
      if (!caregiverMode) tabScanner?.start();
    } else {
      const nextRows = syncPatientSettingsDOM(dom.settingsScanRows, tabGrid, settings);
      tabScanner?.setRows(nextRows);
    }
  }
}

function onPatientSettingClick(item, rIdx, cIdx) {
  if (!caregiverMode) {
    showFeedback("সরাসরি চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
    return;
  }
  handleSelectItem(item, { row: rIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
}

function renderEditor() {
  const runs = editor.getRuns();
  dom.editorOutput.innerHTML = "";
  if (runs.length === 0) {
    const ph = document.createElement("span");
    ph.className = "editor-placeholder";
    ph.textContent = "এখানে আপনার লেখা দেখা যাবে… শুরু করতে সুইচ চাপুন";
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
  dom.pillBold?.classList.toggle("is-on", st.bold);
  dom.pillItalic?.classList.toggle("is-on", st.italic);
  dom.pillUnderline?.classList.toggle("is-on", st.underline);
  dom.pillBold?.setAttribute("aria-pressed", String(Boolean(st.bold)));
  dom.pillItalic?.setAttribute("aria-pressed", String(Boolean(st.italic)));
  dom.pillUnderline?.setAttribute("aria-pressed", String(Boolean(st.underline)));
  dom.editorOutput.scrollTop = dom.editorOutput.scrollHeight;
}

function createScannerUI(getDomGrid, isMain = false) {
  const clearHighlights = () => {
    const { rowEls, cellEls } = getDomGrid();
    rowEls.forEach((el) => el.classList.remove("scan-row-active"));
    cellEls.forEach((r) => r.forEach((c) => c.classList.remove("scan-cell-active")));
  };

  return {
    showRow(r) {
      clearHighlights();
      dom.bannerPaused.classList.add("is-hidden");
      dom.bannerAsleep.classList.add("is-hidden");
      const { rowEls } = getDomGrid();
      if (rowEls[r]) rowEls[r].classList.add("scan-row-active");
      if (!isMain && activeOverlay === "pain" && painStep === "part" && overlayScanner?.rows) {
        const rowItems = overlayScanner.rows[r] || [];
        const partIds = rowItems
          .map((it) => (it?.cmd === "chest_breathing_alert" ? "chest" : it?.part || ""))
          .filter(Boolean);
        highlightBodyParts(dom.painBodymapMount, partIds);
      }
      if (isMain) setStatusUI(`আলো পছন্দের জায়গায় এলে সুইচ চাপুন`, "scan");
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
      }
      if (!isMain && activeOverlay === "pain" && painStep === "part" && overlayScanner?.rows) {
        const activeItem = overlayScanner.rows[r]?.[c];
        const partId = activeItem?.cmd === "chest_breathing_alert" ? "chest" : activeItem?.part || "";
        highlightBodyParts(dom.painBodymapMount, partId ? [partId] : []);
      }
      if (isMain) setStatusUI(`ঘরে আলো এলে সুইচ চাপুন`, "scan");
    },
    flash(r, c) {
      clearTimeout(flashTimer);
      const { cellEls } = getDomGrid();
      const cell = cellEls[r]?.[c];
      if (!cell) return;
      cell.classList.add("scan-cell-flash");
      flashTimer = setTimeout(() => cell.classList.remove("scan-cell-flash"), 450);
    },
    showPaused() {
      clearHighlights();
      dom.bannerAsleep.classList.add("is-hidden");
      if (!caregiverMode) dom.bannerPaused.classList.remove("is-hidden");
      if (isMain) {
        setStatusUI(
          caregiverMode ? "পরিচর্যাকারী মোড চালু" : "বিরতি চলছে। আবার শুরু করতে সুইচ চাপুন।",
          "pause"
        );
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
            note.className = "overlay-sleep-note";
            note.textContent = "বিশ্রাম চলছে। আবার শুরু করতে সুইচ চাপুন।";
            card.prepend(note);
          }
        } else {
          dom.bannerAsleep.classList.remove("is-hidden");
        }
      }
      if (isMain) setStatusUI("বিশ্রাম চলছে। সুইচ চাপুন।", "asleep");
    },
    clear() {
      clearHighlights();
    },
  };
}

function getWriteStructSignature(preview) {
  const karActive = Boolean(preview?.canAttachSign && preview?.signBase);
  const postMarkActive = Boolean(!karActive && preview?.canAttachMark && preview?.signBase);
  const base = karActive || postMarkActive ? preview.signBase : "";
  return `${writePage}:${writeKarPage}:${karActive}:${postMarkActive}:${base}:${settings.writeLayout}:${settings.boardMode}`;
}

function formatShortBnTime(date = new Date()) {
  const h24 = date.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = String(date.getMinutes()).padStart(2, "0");
  return toBnDigits(`${h12}:${mm}`);
}

function updateCallStatusPill(ok, date = new Date()) {
  if (!dom.callStatusPill) return;
  dom.callStatusPill.classList.remove("is-hidden", "is-failed");
  if (ok) {
    dom.callStatusPill.textContent = `ফোনে পাঠানো হয়েছে, ${formatShortBnTime(date)}`;
  } else {
    dom.callStatusPill.textContent = "ফোনে যায়নি";
    dom.callStatusPill.classList.add("is-failed");
  }
}

function clearPainCountdownTimers() {
  if (!pendingPainAlert) return;
  if (pendingPainAlert.timerId) clearTimeout(pendingPainAlert.timerId);
  if (pendingPainAlert.intervalId) clearInterval(pendingPainAlert.intervalId);
  pendingPainAlert = null;
}

function finalizePainAlert({ partId, levelId, isTestClick = false, isBreathing = false }) {
  clearPainCountdownTimers();
  const sentence = isBreathing ? "আমার শ্বাস নিতে কষ্ট হচ্ছে" : formatPainSentence(partId, levelId);
  if (isTestClick) {
    tts.speak(sentence);
    showQuickReplyFlash("পরীক্ষা: পাঠানো হয়নি", 2400);
    closeOverlay({ resumeWrite: true });
    return;
  }
  tts.speak(sentence);
  showQuickReplyFlash(isBreathing ? "শ্বাস নিতে কষ্ট হচ্ছে" : sentence, isBreathing ? 3200 : 3000);
  painLog = appendPainLogEntry(painLog, { part: isBreathing ? "breathing" : partId, level: isBreathing ? "urgent" : levelId });
  renderPainLogUI();
  closeOverlay({ resumeWrite: true });
  if (telegramCode) {
    dispatchTelegramCall(isBreathing ? { type: "breathing" } : { type: "pain", painPart: partId, painLevel: levelId });
  }
}

function startPainCountdown({ partId, levelId, isTestClick = false }) {
  clearPainCountdownTimers();
  const sec = Math.max(0, Math.min(10, Number(settings.painCancelSec ?? 4)));
  if (sec === 0) {
    finalizePainAlert({ partId, levelId, isTestClick });
    return;
  }
  const sentence = formatPainSentence(partId, levelId);
  const totalMs = sec * 1000;
  painStep = "countdown";
  selectedPainPart = partId;
  pendingPainAlert = {
    partId,
    levelId,
    sentence,
    isTestClick,
    totalMs,
    remainingSec: sec,
    timerId: null,
    intervalId: null,
  };
  openOverlay("pain");

  const updateLabel = (rem) => {
    if (!dom.painCountdownLabel) return;
    if (isTestClick) {
      dom.painCountdownLabel.textContent = `পরীক্ষা: ${toBnDigits(rem)} সেকেন্ড পরে দেখানো হবে (ফোনে যাবে না)`;
    } else if (telegramCode) {
      dom.painCountdownLabel.textContent = `${toBnDigits(rem)} সেকেন্ড পরে ফোনে যাবে`;
    } else {
      dom.painCountdownLabel.textContent = `${toBnDigits(rem)} সেকেন্ড পরে পড়ে শোনাবে`;
    }
  };
  updateLabel(sec);

  if (dom.painCountdownFill) {
    dom.painCountdownFill.style.transition = "none";
    dom.painCountdownFill.style.width = "0%";
    void dom.painCountdownFill.offsetWidth;
    dom.painCountdownFill.style.transition = `width ${totalMs}ms linear`;
    dom.painCountdownFill.style.width = "100%";
  }

  const endAt = Date.now() + totalMs;
  pendingPainAlert.intervalId = setInterval(() => {
    if (!pendingPainAlert) return;
    const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    pendingPainAlert.remainingSec = rem;
    updateLabel(rem);
  }, 200);

  pendingPainAlert.timerId = setTimeout(() => {
    const alert = pendingPainAlert;
    if (!alert) return;
    finalizePainAlert({ partId: alert.partId, levelId: alert.levelId, isTestClick: alert.isTestClick });
  }, totalMs);
}

function cancelPainCountdown() {
  clearPainCountdownTimers();
  painStep = "part";
  selectedPainPart = "";
  openOverlay("pain");
  showFeedback("বাতিল হয়েছে — কিছু পাঠানো হয়নি", false, { icon: "check", durationMs: 2600 });
}

function showQuickReplyFlash(text, durationMs = 2600) {
  if (!dom.quickReplyFlash) return;
  clearTimeout(quickFlashTimer);
  flashBlocking = true;
  writeScanner.pause("quick_flash");
  tabScanner?.pause("quick_flash");
  overlayScanner?.pause("quick_flash");
  dom.quickReplyFlash.textContent = text;
  dom.quickReplyFlash.classList.remove("is-hidden");
  quickFlashTimer = setTimeout(() => {
    dom.quickReplyFlash?.classList.add("is-hidden");
    flashBlocking = false;
    if (
      !caregiverMode &&
      !isMobileNoticeVisible() &&
      !isWelcomeGuideVisible() &&
      !isAccountPopoverOpen() &&
      !(activeOverlay === "pain" && painStep === "countdown")
    ) {
      getActiveScanner()?.start();
    }
  }, durationMs);
}

function renderSuggestionRowDOM(suggestions) {
  const rowEl = writeGrid.rowEls[1];
  if (!rowEl) return;
  const rows = buildWriteRows({
    page: writePage,
    karPage: writeKarPage,
    suggestions,
    suggestionPage: writeSugPage,
    writeLayout: settings.writeLayout,
    signPreview: editor.getSignPreviewState(),
    boardMode: settings.boardMode,
  });
  const sugRow = rows[1];
  rowEl.innerHTML = "";
  rowEl.classList.remove("scan-row--smart-kar-empty", "scan-row-active");

  if (sugRow.length === 0) {
    rowEl.classList.add("scan-row--smart-kar-empty");
    const ph = document.createElement("span");
    ph.className = "smart-kar-placeholder";
    ph.textContent = "এই অংশের জন্য শব্দ পরামর্শ নেই";
    rowEl.appendChild(ph);
    writeGrid.cellEls[1] = [];
    return;
  }
  const cells = sugRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => {
      if (!caregiverMode) return;
      handleSelectItem(item, { row: 1, col: cIdx, selectionId: null, fromCaregiverClick: true });
    });
    rowEl.appendChild(btn);
    return btn;
  });
  writeGrid.cellEls[1] = cells;
}

function rebuildWriteKeyboard({ restart = false } = {}) {
  const signPreview = editor.getSignPreviewState();
  const rows = buildWriteRows({
    page: writePage,
    karPage: writeKarPage,
    suggestions: currentSuggestions,
    suggestionPage: writeSugPage,
    writeLayout: settings.writeLayout,
    signPreview,
    boardMode: settings.boardMode,
  });
  lastWriteSig = getWriteStructSignature(signPreview);
  if (writePage === 2) {
    dom.kbdPageLabel.textContent = "অতিরিক্ত বর্ণ ও যুক্তাক্ষর (পেজ ২)";
    dom.kbdPageLabel.classList.remove("is-empty");
  } else if (settings.writeLayout === "alphabetical") {
    dom.kbdPageLabel.textContent = "বর্ণানুক্রমিক বিন্যাস";
    dom.kbdPageLabel.classList.remove("is-empty");
  } else {
    dom.kbdPageLabel.textContent = "";
    dom.kbdPageLabel.classList.add("is-empty");
  }
  writeGrid = renderGrid(dom.keyboardRows, rows, {
    isWrite: true,
    hasQuickReplyRow: true,
    signPreview,
    onClick: (item, rIdx, cIdx) => {
      if (!caregiverMode) {
        showFeedback("সরাসরি চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
        return;
      }
      handleSelectItem(item, { row: rIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
    },
  });
  writeScanner.setRows(rows);
  pendingGridRebuild = false;
  pendingRow0Render = false;
  if (restart && !caregiverMode && currentTab === "write" && !activeOverlay) {
    writeScanner.start();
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
    14,
    personalModel,
    settings.timeAwareEnabled ? usageData : null
  );
  const signPreview = editor.getSignPreviewState();
  if (!signPreview.canAttachSign) writeKarPage = 0;
  const nextSig = getWriteStructSignature(signPreview);
  const structChanged = nextSig !== lastWriteSig;
  const nextRows = buildWriteRows({
    page: writePage,
    karPage: writeKarPage,
    suggestions: currentSuggestions,
    suggestionPage: writeSugPage,
    writeLayout: settings.writeLayout,
    signPreview,
    boardMode: settings.boardMode,
  });
  writeScanner.setRows(nextRows);
  if (structChanged) {
    if (immediateGrid) {
      rebuildWriteKeyboard({ restart: immediateGrid === "restart" });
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

function getDisplayUser() {
  return currentUser || cachedAuthProfile || null;
}

function getUserInitial(user) {
  const src = String(user?.displayName || user?.email || "গ").trim();
  return src ? src[0].toUpperCase() : "গ";
}

function isAccountPopoverOpen() {
  return Boolean(dom.accountPopover && !dom.accountPopover.classList.contains("is-hidden"));
}

function closeAccountPopover({ resumeScan = false } = {}) {
  if (!isAccountPopoverOpen()) return;
  dom.accountPopover.classList.add("is-hidden");
  dom.acctPopConfirm?.classList.add("is-hidden");
  if (resumeScan && !caregiverMode && !activeOverlay && !isWelcomeGuideVisible() && !isMobileNoticeVisible()) {
    getActiveScanner()?.resume();
  }
}

function openAccountPopover() {
  if (!getDisplayUser() || !dom.accountPopover) return;
  dom.acctPopConfirm?.classList.add("is-hidden");
  dom.accountPopover.classList.remove("is-hidden");
  if (!caregiverMode) getActiveScanner()?.pause("account_popover");
}

// Cloud Sync & Gemini AI (strict opt-in, counts only)
function updateAccountUI(statusMsg = "", isError = false) {
  const wc = Object.keys(personalModel.words || {}).length;
  const bc = Object.keys(personalModel.bigrams || {}).length;
  const activeUser = getDisplayUser();
  const initial = activeUser ? getUserInitial(activeUser) : "গ";

  if (dom.btnAuthHeader) {
    if (activeUser) {
      const shortName = (activeUser.displayName || activeUser.email || "অ্যাকাউন্ট").split(/\s+/)[0].slice(0, 12);
      dom.btnAuthHeader.classList.add("is-signed-in");
      dom.btnAuthHeader.textContent = "";
      const chip = document.createElement("span");
      chip.className = "auth-avatar-chip";
      chip.textContent = initial;
      chip.setAttribute("aria-hidden", "true");
      const lbl = document.createElement("span");
      lbl.textContent = shortName;
      dom.btnAuthHeader.append(chip, lbl);
      dom.btnAuthHeader.title = `${activeUser.displayName || ""} (${activeUser.email || ""})`;
    } else if (authRestoring) {
      dom.btnAuthHeader.classList.add("is-signed-in");
      setInlineIconLabel(dom.btnAuthHeader, "user", "যাচাই হচ্ছে…", 15);
      dom.btnAuthHeader.title = "লগইন অবস্থা যাচাই করা হচ্ছে…";
    } else {
      dom.btnAuthHeader.classList.remove("is-signed-in");
      setInlineIconLabel(dom.btnAuthHeader, "user", "Google দিয়ে লগইন", 15);
      dom.btnAuthHeader.title = "Google দিয়ে সরাসরি লগইন করুন";
      closeAccountPopover();
    }
  }
  if (dom.acctPopAvatar) dom.acctPopAvatar.textContent = initial;
  if (dom.acctPopName) dom.acctPopName.textContent = activeUser?.displayName || "Google অ্যাকাউন্ট";
  if (dom.acctPopEmail) dom.acctPopEmail.textContent = activeUser?.email || "";
  if (dom.acctPopStatus) {
    dom.acctPopStatus.textContent = statusMsg
      ? statusMsg
      : authRestoring && !currentUser
        ? "অ্যাকাউন্ট সিঙ্ক যাচাই হচ্ছে…"
        : `সিঙ্ক চালু · শেখা শব্দ: ${toBnDigits(wc)} · জোড়া: ${toBnDigits(bc)}`;
  }
  if (dom.accountAvatarLg) dom.accountAvatarLg.textContent = initial;
  if (dom.accountStatusTitle) {
    dom.accountStatusTitle.textContent = activeUser
      ? `${activeUser.displayName || activeUser.email || "Google অ্যাকাউন্ট"}`
      : "অতিথি মোড (স্থানীয়ভাবে সংরক্ষিত)";
  }
  if (dom.accountStatusDesc) {
    dom.accountStatusDesc.classList.toggle("is-error", Boolean(statusMsg && isError));
    if (statusMsg) {
      dom.accountStatusDesc.textContent = statusMsg;
    } else if (activeUser) {
      dom.accountStatusDesc.textContent =
        "ক্লাউড সিঙ্ক চালু — শুধু সেটিংস, ফ্রেজ ও শব্দের জোড়া (bigram count) সিঙ্ক হচ্ছে। পুরো বাক্য কখনোই সিঙ্ক হয় না।";
    } else {
      dom.accountStatusDesc.textContent =
        "লগইন না করলেও সবকিছু স্বাভাবিকভাবে চলে। Google দিয়ে লগইন করলে শুধু সেটিংস, ফ্রেজ ও শব্দের জোড়া (bigram count) সিঙ্ক হয় — পুরো বাক্য কখনোই সিঙ্ক হয় না।";
    }
  }
  dom.btnGoogleLogin?.classList.toggle("is-hidden", Boolean(activeUser));
  dom.btnCloudSync?.classList.toggle("is-hidden", !activeUser);
  dom.btnGoogleLogout?.classList.toggle("is-hidden", !activeUser);
  syncCaregiverControls(dom, settings, personalModel);
}

function scheduleCloudSettingsPush() {
  if (!currentUser) return;
  clearTimeout(settingsSyncTimer);
  settingsSyncTimer = setTimeout(() => {
    if (currentUser) pushUserSettings(currentUser.uid, settings).catch(() => {});
  }, 1500);
}

function scheduleCloudPhrasesPush() {
  if (!currentUser) return;
  clearTimeout(phrasesSyncTimer);
  phrasesSyncTimer = setTimeout(() => {
    if (currentUser) pushUserPhrases(currentUser.uid, phraseCategories).catch(() => {});
  }, 1200);
}

function scheduleNgramFlush() {
  if (!currentUser || !hasAnyTrainingData(pendingNgramDelta)) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => flushPendingNgramsNow(), 4000);
}

async function flushPendingNgramsNow() {
  if (!currentUser || !hasAnyTrainingData(pendingNgramDelta)) return;
  const uid = currentUser.uid;
  const snap = pendingNgramDelta;
  pendingNgramDelta = { words: {}, bigrams: {}, updatedAt: 0 };
  savePendingDelta(pendingNgramDelta);
  try {
    const merged = await flushNgramDeltas(uid, snap, personalModel);
    personalModel = savePersonalModel(mergeNgramModels(personalModel, merged, "max"));
    syncCaregiverControls(dom, settings, personalModel);
  } catch {
    pendingNgramDelta = savePendingDelta(mergeNgramModels(pendingNgramDelta, snap, "add"));
  }
}

function learnFinalizedWord(prevWord, nextWord) {
  const res = recordWordSequence(personalModel, prevWord, nextWord);
  if (!res.changed) return;
  personalModel = savePersonalModel(res.model);
  pendingNgramDelta = savePendingDelta(mergeNgramModels(pendingNgramDelta, res.delta, "add"));
  usageData = recordUsageWord(usageData, nextWord);
  lastWriteWordPrev = sanitizeWord(nextWord);
  syncCaregiverControls(dom, settings, personalModel);
  scheduleNgramFlush();
}

function getLastSentenceWords(maxCount = 3) {
  const text = editor.getPlainText();
  const lastBreak = Math.max(text.lastIndexOf("।"), text.lastIndexOf("?"));
  const active = (lastBreak === -1 ? text : text.slice(lastBreak + 1)).trim();
  if (!active) return [];
  return active.split(/\s+/).map((w) => sanitizeWord(w)).filter(Boolean).slice(-maxCount);
}

function setAiBadgeVisible(show) {
  dom.aiStatusBadge?.classList.toggle("is-hidden", !show);
}

function cancelPendingGemini() {
  if (geminiAbortController) {
    try { geminiAbortController.abort(); } catch {}
    geminiAbortController = null;
  }
}

async function maybeFetchGeminiSuggestions(localList) {
  cancelPendingGemini();
  setAiBadgeVisible(false);
  if (currentTab !== "write" || activeOverlay || !settings.geminiEnabled) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  if (editor.getPrefix().trim()) return;
  const lastWords = getLastSentenceWords(3);
  if (lastWords.length === 0) return;
  const lastWord = lastWords[lastWords.length - 1];
  const hasStrongSharedBg = Object.keys(lexicon.bigram || {}).some((p) => p.startsWith(`${lastWord} `));
  const hasPersonalBg = getPersonalBigramCount(personalModel, lastWord, localList[0] || "") > 0;
  if (lastWords.length < 2 && localList.length >= 5 && (hasStrongSharedBg || hasPersonalBg)) return;

  const cacheKey = lastWords.join(" ");
  const applyGemini = (geminiWords) => {
    if (!Array.isArray(geminiWords) || geminiWords.length === 0) return;
    if (getLastSentenceWords(3).join(" ") !== cacheKey || editor.getPrefix().trim()) return;
    currentSuggestions = mergeSuggestions(localList, geminiWords, { maxLocalLead: 3, maxTotal: 14 });
    setAiBadgeVisible(true);
    const nextRows = buildWriteRows({
      page: writePage,
      karPage: writeKarPage,
      suggestions: currentSuggestions,
      suggestionPage: writeSugPage,
      writeLayout: settings.writeLayout,
      signPreview: editor.getSignPreviewState(),
      boardMode: settings.boardMode,
    });
    writeScanner.setRows(nextRows);
    const scanningRow1 = !writeScanner.paused && !writeScanner.asleep && writeScanner.r === 1;
    if (scanningRow1) pendingRow0Render = true;
    else {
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
    applyGemini(data.suggestions);
  } catch {
  } finally {
    clearTimeout(timeoutId);
    if (geminiAbortController === controller) geminiAbortController = null;
  }
}

async function syncAfterLogin(user) {
  currentUser = user;
  authRestoring = false;
  if (user) {
    saveCachedAuthProfile(user);
    cachedAuthProfile = loadCachedAuthProfile();
  } else {
    clearCachedAuthProfile();
    cachedAuthProfile = null;
    updateAccountUI();
    return;
  }
  updateAccountUI("ক্লাউড থেকে আপনার সেটিংস, ফ্রেজ ও শব্দের জোড়া আনা হচ্ছে…");
  try {
    const remote = await pullUserCloudData(user.uid);
    if (remote.ngrams) {
      const localHas = hasAnyTrainingData(personalModel);
      const merged = mergeNgramModels(remote.ngrams, personalModel, "max");
      personalModel = savePersonalModel(merged);
      pendingNgramDelta = savePendingDelta({ words: {}, bigrams: {}, updatedAt: 0 });
      if (localHas) await flushNgramDeltas(user.uid, { words: {}, bigrams: {}, updatedAt: 0 }, merged).catch(() => {});
    } else if (hasAnyTrainingData(personalModel)) {
      await flushNgramDeltas(user.uid, { words: {}, bigrams: {}, updatedAt: 0 }, personalModel).catch(() => {});
      pendingNgramDelta = savePendingDelta({ words: {}, bigrams: {}, updatedAt: 0 });
    }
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
    if (remote.phrases && remote.phrases.length > 0) {
      phraseCategories = savePhrases(remote.phrases);
      if (currentTab === "phrases") rebuildPhraseBoard();
    } else if (phraseCategories.length > 0) {
      await pushUserPhrases(user.uid, phraseCategories).catch(() => {});
    }
    // Telegram pairing code stays saved across devices until explicitly removed by the user!
    if (remote.telegramCode) {
      const saved = saveTelegramCode(remote.telegramCode);
      if (saved.ok) {
        telegramCode = saved.code;
        syncTelegramUI("আপনার Google অ্যাকাউন্ট থেকে Telegram কোড ফিরে এসেছে।", false);
      }
    } else if (telegramCode) {
      await pushUserTelegramCode(user.uid, telegramCode).catch(() => {});
    }
    refreshSuggestions({ immediateRow0: true, immediateGrid: currentTab === "write" });
    updateAccountUI();
    showFeedback("Google অ্যাকাউন্টের সাথে সিঙ্ক সম্পন্ন হয়েছে।", false, { icon: "check" });
  } catch (err) {
    updateAccountUI(formatFirebaseErrorBn(err), true);
  }
}

// Export helpers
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
    showFeedback("PDF সেভ করার আগে কিছু লিখুন।", true);
    return;
  }
  try {
    const blob = await buildPdfBlob({
      runs: editor.getRuns(),
      fontFamily: settings.editorFont,
      fontSizePx: settings.editorFontSize,
    });
    downloadBlob(blob, `sahay-note-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.pdf`);
    showFeedback("PDF ফাইল ডাউনলোড হয়েছে।", false, { icon: "fileText" });
  } catch {
    showFeedback("PDF তৈরি করতে সমস্যা হয়েছে।", true);
  }
}

function handleExportDocx() {
  if (editor.isEmpty()) {
    showFeedback("Word সেভ করার আগে কিছু লিখুন।", true);
    return;
  }
  try {
    const blob = buildDocxBlob({
      runs: editor.getRuns(),
      fontFamily: settings.editorFont,
      fontSizePx: settings.editorFontSize,
    });
    downloadBlob(blob, `sahay-note-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.docx`);
    showFeedback("Word ফাইল ডাউনলোড হয়েছে।", false, { icon: "fileText" });
  } catch {
    showFeedback("Word ফাইল তৈরি করতে সমস্যা হয়েছে।", true);
  }
}

function triggerCsvDownload() {
  const csv = logger.toCSV();
  downloadBlob(
    new Blob([csv], { type: "text/csv;charset=utf-8;" }),
    `sahay-log-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.csv`
  );
  showFeedback(`CSV লগ ডাউনলোড হয়েছে (${toBnDigits(logger.getEvents().length)} টি ইভেন্ট)।`);
}

// Practice helpers
function getCurrentTargetSentence() {
  return COVERAGE_20_SENTENCES[practiceSentenceIdx]?.text || "আমি পানি খাবো।";
}

function populatePracticeControls() {
  if (dom.practiceSentenceSelect && dom.practiceSentenceSelect.options.length === 0) {
    COVERAGE_20_SENTENCES.forEach((s, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = `${toBnDigits(idx + 1)}. ${s.text}`;
      dom.practiceSentenceSelect.appendChild(opt);
    });
  }
  if (dom.practiceSentenceSelect) dom.practiceSentenceSelect.value = String(practiceSentenceIdx);
  if (dom.practiceModeSelect) dom.practiceModeSelect.value = practiceMode;
}

function renderPracticeDisplay() {
  const target = getCurrentTargetSentence();
  const typed = practiceEditor.getPlainText();
  const normTarget = normalizeBangla(target);
  const normTyped = normalizeBangla(typed);
  let matchLen = 0;
  while (matchLen < normTarget.length && matchLen < normTyped.length && normTarget[matchLen] === normTyped[matchLen]) matchLen++;

  if (dom.practiceSentIdx) {
    dom.practiceSentIdx.textContent = `${toBnDigits(practiceSentenceIdx + 1)}/${toBnDigits(COVERAGE_20_SENTENCES.length)}`;
  }
  if (dom.practiceTargetText) {
    dom.practiceTargetText.innerHTML = "";
    const ok = document.createElement("span");
    ok.className = "practice-match-ok";
    ok.textContent = normTarget.slice(0, matchLen);
    const rest = document.createElement("span");
    rest.className = "practice-match-rest";
    rest.textContent = normTarget.slice(matchLen);
    dom.practiceTargetText.append(ok, rest);
  }
  if (dom.practiceTypedText) dom.practiceTypedText.textContent = typed;
  if (!dom.practiceMetricsBar) return;

  const elapsedMs = practiceTrial.startedAt ? Math.max(0, Date.now() - practiceTrial.startedAt) : 0;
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
  const m = computeTrialMetrics({
    target,
    typed,
    elapsedMs,
    selectedItems: practiceTrial.selectedItems,
    physicalPresses: practiceTrial.physicalPresses,
    correctedErrors: practiceTrial.correctedErrors,
    plainBaselinePresses: plainEst.estimatedPresses,
  });
  const isMouse = practiceTrial.usedMouse && practiceTrial.physicalPresses === 0;
  const pills = [
    `<span class="practice-metric-pill">অনুমানিত সময়: ${toBnDigits((est.estimatedMs / 1000).toFixed(1))} সে. (${toBnDigits(est.estimatedPresses)} চাপ)</span>`,
    `<span class="practice-metric-pill">মাপা সময়: ${toBnDigits(m.elapsedSec)} সে.</span>`,
    `<span class="practice-metric-pill">নির্বাচন: ${toBnDigits(m.selectedItems)} · চাপ: ${toBnDigits(m.physicalPresses)}</span>`,
    `<span class="practice-metric-pill">সংশোধিত ভুল: ${toBnDigits(m.correctedErrors)}</span>`,
    `<span class="practice-metric-pill">বাটন সাশ্রয়: ${toBnDigits(m.textSelectionSavingsPct)}%</span>`,
  ];
  if (isMouse) {
    pills.push(`<span class="practice-mouse-note">সঠিক মাপ পেতে Space সুইচ ব্যবহার করুন</span>`);
  } else {
    pills.push(
      `<span class="practice-metric-pill">বর্ণ/মিনিট: ${toBnDigits(m.cpm)}</span>`,
      `<span class="practice-metric-pill">সুইচ সাশ্রয়: ${toBnDigits(m.switchActivationSavingsPct)}%</span>`
    );
  }
  dom.practiceMetricsBar.innerHTML = pills.join("");
}

function getPracticeStructSignature(preview) {
  const karActive = Boolean(preview?.canAttachSign && preview?.signBase);
  const postMarkActive = Boolean(!karActive && preview?.canAttachMark && preview?.signBase);
  const base = karActive || postMarkActive ? preview.signBase : "";
  return `${practicePage}:${practiceKarPage}:${karActive}:${postMarkActive}:${base}:${practiceMode}`;
}

function resetPracticeTrial({ hideBanner = true } = {}) {
  practiceEditor.chars = [];
  practiceEditor.undoStack = [];
  practiceEditor.version = 0;
  practicePage = 1;
  practiceKarPage = 0;
  practiceTrial = {
    startedAt: null,
    selectedItems: 0,
    physicalPresses: 0,
    usedMouse: false,
    correctedErrors: 0,
    undoneIds: new Set(),
    completed: false,
  };
  if (hideBanner) dom.practiceResultBanner?.classList.add("is-hidden");
  logger.setLayoutMode(practiceMode);
  logger.setTargetSentence(getCurrentTargetSentence());
  refreshPracticeSuggestions({ immediateRow0: false });
  renderPracticeDisplay();
}

function refreshPracticeSuggestions({ immediateRow0 = false, immediateGrid = false } = {}) {
  practiceSuggestions =
    practiceMode === "frequency_prediction"
      ? suggestLocal(practiceEditor.getPrefix(), practiceEditor.getPrevWord(), lexicon.words, lexicon.bigram, 5)
      : [];
  const signPreview = practiceEditor.getSignPreviewState();
  if (!signPreview.canAttachSign) practiceKarPage = 0;
  const nextSig = getPracticeStructSignature(signPreview);
  const structChanged = nextSig !== lastPracticeSig;
  const nextRows = buildPracticeRows({
    page: practicePage,
    karPage: practiceKarPage,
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
        if (immediateGrid === "restart" && !caregiverMode && !activeOverlay) tabScanner.start();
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
    rowEl.classList.remove("scan-row--smart-kar-empty", "scan-row-active");
    if (sugRow.length === 0) {
      rowEl.classList.add("scan-row--smart-kar-empty");
      const ph = document.createElement("span");
      ph.className = "smart-kar-placeholder";
      ph.textContent = practiceMode === "frequency_prediction" ? "শব্দ পরামর্শ নেই" : "এই মোডে শব্দ পরামর্শ বন্ধ";
      rowEl.appendChild(ph);
      tabGrid.cellEls[0] = [];
    } else {
      tabGrid.cellEls[0] = sugRow.map((item, cIdx) => {
        const btn = createKeyButton(item);
        btn.addEventListener("click", () => {
          if (!caregiverMode) return;
          handleSelectItem(item, { row: 0, col: cIdx, selectionId: null, fromCaregiverClick: true });
        });
        rowEl.appendChild(btn);
        return btn;
      });
    }
  }
}

function completePracticeTrial() {
  if (practiceTrial.completed) return;
  practiceTrial.completed = true;
  const target = getCurrentTargetSentence();
  const typed = practiceEditor.getPlainText();
  const elapsedMs = practiceTrial.startedAt ? Math.max(0, Date.now() - practiceTrial.startedAt) : 0;
  const plainEst = predictSmartWriteKlmSentence({
    sentence: target,
    writeLayout: "alphabetical",
    usePrediction: false,
    words: lexicon.words,
    bigram: lexicon.bigram,
    dwellMs: settings.dwellMs,
  });
  const m = computeTrialMetrics({
    target,
    typed,
    elapsedMs,
    selectedItems: practiceTrial.selectedItems,
    physicalPresses: practiceTrial.physicalPresses,
    correctedErrors: practiceTrial.correctedErrors,
    plainBaselinePresses: plainEst.estimatedPresses,
  });
  const isMouse = practiceTrial.usedMouse && practiceTrial.physicalPresses === 0;
  logger.log("trial_completed", {
    dwellMs: tabScanner?.dwell ?? settings.dwellMs,
    targetSentence: target,
    layoutMode: practiceMode,
    elapsedMs,
    note: `input=${isMouse ? "mouse" : "switch"};cpm=${m.cpm};sel=${m.selectedItems};press=${m.physicalPresses};corrErr=${m.correctedErrors};uncorrErr=${m.uncorrectedErrors};textSav=${m.textSelectionSavingsPct}%;switchSav=${m.switchActivationSavingsPct}%`,
  });
  updateLogCount();
  renderPracticeDisplay();
  if (dom.practiceResultBanner && dom.practiceResultText) {
    dom.practiceResultText.textContent = caregiverMode
      ? `অনুশীলন সম্পন্ন! সময় ${toBnDigits(m.elapsedSec)} সে. · বর্ণ/মিনিট: ${toBnDigits(m.cpm)} · বাটন সাশ্রয়: ${toBnDigits(m.textSelectionSavingsPct)}%`
      : "দারুণ! বাক্যটি সম্পূর্ণ হয়েছে।";
    dom.practiceResultBanner.classList.remove("is-hidden");
  }
}

function refreshTopPhrasesSnapshot() {
  sessionTopPhrases =
    settings.timeAwareEnabled !== false
      ? getTimeAwareTopPhrases(usageData, phraseCategories, { limit: 4 })
      : [];
}

// Phrase Board rebuild helper (uses snapshot computed on tab open — NEVER shifts mid-scan!)
function rebuildPhraseBoard() {
  const built = renderPhraseBoardDOM({
    dom,
    categories: phraseCategories,
    activeCatId: activePhraseCatId,
    topPhrases: sessionTopPhrases,
    caregiverMode,
    onSelectItem: (item, rIdx, cIdx) => {
      if (!caregiverMode) {
        showFeedback("সরাসরি চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
        return;
      }
      handleSelectItem(item, { row: rIdx, col: cIdx, selectionId: null, fromCaregiverClick: true });
    },
    onSavePhrase: (catId, phraseId, nextText) => {
      if (!nextText) return;
      phraseCategories = savePhrases(updatePhraseInCategory(phraseCategories, catId, phraseId, nextText));
      scheduleCloudPhrasesPush();
      rebuildPhraseBoard();
      showFeedback(`সংরক্ষিত হয়েছে: "${nextText}"`);
    },
    onDeletePhrase: (catId, phraseObj) => {
      lastDeletedPhraseBackup = phraseCategories.map((c) => ({ ...c, phrases: c.phrases.map((x) => ({ ...x })) }));
      phraseCategories = savePhrases(deletePhraseFromCategory(phraseCategories, catId, phraseObj.id));
      scheduleCloudPhrasesPush();
      rebuildPhraseBoard();
      showFeedback(`মুছে ফেলা হয়েছে: "${phraseObj.text}"`, true, {
        durationMs: 6000,
        onUndo: () => {
          if (!lastDeletedPhraseBackup) return;
          phraseCategories = savePhrases(lastDeletedPhraseBackup);
          lastDeletedPhraseBackup = null;
          rebuildPhraseBoard();
          showFeedback("বাক্য ফিরিয়ে আনা হয়েছে।", false, { icon: "check" });
        },
      });
    },
  });
  tabGrid = built.grid;
  tabScanner?.setRows(built.rows);
  return built.rows;
}

function recordTypingSelectionForAdaptive(kind, meta) {
  if (!meta) return;
  if (meta.fromCaregiverClick) {
    if (adaptive.calibrating) {
      showFeedback("বেসলাইন শুধু Space সুইচে মাপা হয়।", true);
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
    showFeedback(`বেসলাইন চলছে: ${toBnDigits(res.count)}/১০`, false, { icon: "clock" });
  }
}

// Primary Selection Dispatcher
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
      practiceKarPage = 0;
      practiceTrial.selectedItems++;
      renderPracticeDisplay();
      refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      if (normalizeBangla(practiceEditor.getPlainText().trim()) === normalizeBangla(getCurrentTargetSentence().trim())) {
        completePracticeTrial();
      }
    } else {
      playSwitchSound(true);
      writeKarPage = 0;
      if (item.output === "।" || item.output === "?") {
        if (!prevWasSugSpace) {
          const beforePunct = targetEd.getPlainText().slice(0, -item.output.length).trim();
          const lastWord = beforePunct ? beforePunct.split(/\s+/).pop() : "";
          if (lastWord) learnFinalizedWord(lastWriteWordPrev, lastWord);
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
      practiceKarPage = 0;
      practiceTrial.selectedItems++;
      renderPracticeDisplay();
      refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      if (normalizeBangla(practiceEditor.getPlainText().trim()) === normalizeBangla(getCurrentTargetSentence().trim())) {
        completePracticeTrial();
      }
    } else {
      writeKarPage = 0;
      learnFinalizedWord(prevBeforeSug, item.word);
      maybeSpeakCompletedWord(item.word);
      renderEditor();
      refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      maybeFetchGeminiSuggestions(currentSuggestions);
      recordTypingSelectionForAdaptive("suggestion", meta);
    }
    return "continue";
  }

  switch (item.cmd) {
    case "kar_more":
    case "kar_prev": {
      const nextKar = item.cmd === "kar_more" ? 1 : 0;
      if (inPractice) {
        practiceKarPage = nextKar;
        if (meta.fromCaregiverClick) {
          const rows = buildActiveTabView("practice");
          tabScanner?.setRows(rows);
        } else {
          pendingTabRebuild = true;
          tabScanner?.setRows(
            buildPracticeRows({
              page: practicePage,
              karPage: practiceKarPage,
              suggestions: practiceSuggestions,
              layoutMode: practiceMode,
              signPreview: practiceEditor.getSignPreviewState(),
            })
          );
        }
      } else {
        writeKarPage = nextKar;
        if (meta.fromCaregiverClick) rebuildWriteKeyboard({ restart: false });
        else {
          pendingGridRebuild = true;
          writeScanner.setRows(
            buildWriteRows({
              page: writePage,
              karPage: writeKarPage,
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
    }

    case "space": {
      const textBeforeSpace = !inPractice ? targetEd.getPlainText() : "";
      const prevWasSug = !inPractice && targetEd._lastWasSugSpace;
      targetEd.insertSpace(meta.selectionId);
      if (inPractice) {
        practiceKarPage = 0;
        practiceTrial.selectedItems++;
        renderPracticeDisplay();
        refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      } else {
        writeKarPage = 0;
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
        practiceKarPage = 0;
        renderPracticeDisplay();
        refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      } else {
        writeKarPage = 0;
        lastWriteWordPrev = sanitizeWord(targetEd.getPrevWord());
        renderEditor();
        refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      }
      return "continue";

    case "undo":
    case "practice_undo": {
      const res = targetEd.undo();
      if (!res.ok) showFeedback("ফেরার মতো কিছু নেই।");
      else if (inPractice) {
        practiceKarPage = 0;
        renderPracticeDisplay();
        refreshPracticeSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
        showFeedback("আগের অবস্থায় ফিরেছে।");
      } else {
        writeKarPage = 0;
        renderEditor();
        refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
        showFeedback("আগের অবস্থায় ফিরেছে।");
      }
      return "continue";
    }

    case "more_words": {
      writeSugPage = writeSugPage === 0 ? 1 : 0;
      const nextRows = buildWriteRows({
        page: writePage,
        karPage: writeKarPage,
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
    case "page1": {
      const nextPage = item.cmd === "page2" ? 2 : 1;
      if (inPractice) {
        practicePage = nextPage;
        practiceKarPage = 0;
        if (meta.fromCaregiverClick) {
          const rows = buildActiveTabView("practice");
          tabScanner?.setRows(rows);
        } else {
          pendingTabRebuild = true;
          tabScanner?.setRows(
            buildPracticeRows({
              page: practicePage,
              karPage: practiceKarPage,
              suggestions: practiceSuggestions,
              layoutMode: practiceMode,
              signPreview: practiceEditor.getSignPreviewState(),
            })
          );
        }
      } else {
        writePage = nextPage;
        writeKarPage = 0;
        if (meta.fromCaregiverClick) rebuildWriteKeyboard({ restart: false });
        else {
          pendingGridRebuild = true;
          writeScanner.setRows(
            buildWriteRows({
              page: writePage,
              karPage: writeKarPage,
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
    }

    case "quick_reply": {
      const spoken = item.text || item.display || "";
      if (spoken) {
        tts.speak(spoken);
        showQuickReplyFlash(spoken, 2600);
        return "stop";
      }
      return "continue";
    }

    case "quick_pain":
    case "pain_menu":
      clearPainCountdownTimers();
      painStep = "part";
      selectedPainPart = "";
      if (item.cmd === "quick_pain") {
        tts.speak(item.text || "আমার ব্যথা করছে");
        showQuickReplyFlash("ব্যথা করছে", 1200);
      }
      openOverlay("pain");
      return "stop";

    case "select_pain_part":
      clearPainCountdownTimers();
      selectedPainPart = item.part || "";
      painStep = "level";
      openOverlay("pain");
      return "stop";

    case "pain_back_to_part":
      clearPainCountdownTimers();
      selectedPainPart = "";
      painStep = "part";
      openOverlay("pain");
      return "stop";

    case "select_pain_level": {
      const partId = item.part || selectedPainPart;
      const levelId = item.level || "mild";
      const isTestClick = Boolean(meta?.fromCaregiverClick || caregiverMode);
      if ((levelId === "mild" || levelId === "moderate") && Number(settings.painCancelSec ?? 4) > 0) {
        startPainCountdown({ partId, levelId, isTestClick });
        return "stop";
      }
      finalizePainAlert({ partId, levelId, isTestClick });
      return "stop";
    }

    case "cancel_pain_send":
      cancelPainCountdown();
      return "stop";

    case "chest_breathing_alert": {
      const isTestClick = Boolean(meta?.fromCaregiverClick || caregiverMode);
      playAlertChime(2);
      finalizePainAlert({ partId: "breathing", levelId: "urgent", isTestClick, isBreathing: true });
      return "stop";
    }

    case "quick_call": {
      const isTestClick = Boolean(meta?.fromCaregiverClick || caregiverMode);
      if (isTestClick) {
        playAlertChime(1);
        showQuickReplyFlash("পরীক্ষা: পাঠানো হয়নি", 2200);
        return "stop";
      }
      const hasVoice = tts.getStatusSummary().hasBanglaVoice;
      if (hasVoice) {
        playAlertChime(1);
        tts.speak("দয়া করে একটু কাছে আসুন, আমার সহায়তা প্রয়োজন।");
        showFeedback("ডাকা হচ্ছে, একটু অপেক্ষা করুন।", true, { icon: "bell" });
      } else {
        playAlertChime(3);
        showFeedback("৩ বার সতর্কতা রিং বাজানো হয়েছে।", true, { icon: "bell" });
      }
      if (telegramCode) {
        dispatchTelegramCall({ type: "call" });
      }
      return "continue";
    }

    case "speak": {
      const text = targetEd.getPlainText();
      const res = tts.speak(text);
      if (!res.ok) showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
      else showFeedback(`বলা হচ্ছে: "${text.trim()}"`, false, { icon: "volume" });
      return "continue";
    }

    case "speak_pain_part": {
      tts.speak(item.text);
      if (dom.phraseSpeakStatus) dom.phraseSpeakStatus.textContent = `"${item.text}"`;
      showFeedback(`বলা হচ্ছে: "${item.text}"`, false, { icon: "volume" });
      closeOverlay({ resumeWrite: false });
      return "navigate";
    }

    case "speak_phrase": {
      if (item.phraseId) {
        usageData = recordUsagePhrase(usageData, item.phraseId);
      }
      if (dom.phraseSpeakStatus) dom.phraseSpeakStatus.textContent = `"${item.text}"`;
      tts.playPhraseAudio(item.audio || "", item.text).then((res) => {
        if (res && !res.ok) showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
        else showFeedback(`বলা হচ্ছে: "${item.text}"`, false, { icon: "volume" });
      });
      return "continue";
    }

    case "phrase_category":
      activePhraseCatId = item.categoryId;
      if (meta.fromCaregiverClick) rebuildPhraseBoard();
      else {
        pendingTabRebuild = true;
        tabScanner?.setRows(buildPhraseBoardRows(phraseCategories, activePhraseCatId));
      }
      return "continue";

    case "practice_reset":
      resetPracticeTrial();
      if (meta.fromCaregiverClick) tabScanner?.setRows(buildActiveTabView("practice"));
      else {
        pendingTabRebuild = true;
        tabScanner?.setRows(
          buildPracticeRows({
            page: practicePage,
            karPage: practiceKarPage,
            suggestions: practiceSuggestions,
            layoutMode: practiceMode,
            signPreview: practiceEditor.getSignPreviewState(),
          })
        );
      }
      showFeedback("নতুন করে শুরু হলো।");
      return "continue";

    case "practice_next_sentence":
      practiceSentenceIdx = (practiceSentenceIdx + 1) % COVERAGE_20_SENTENCES.length;
      populatePracticeControls();
      resetPracticeTrial();
      if (meta.fromCaregiverClick) tabScanner?.setRows(buildActiveTabView("practice"));
      else {
        pendingTabRebuild = true;
        tabScanner?.setRows(
          buildPracticeRows({
            page: practicePage,
            karPage: practiceKarPage,
            suggestions: practiceSuggestions,
            layoutMode: practiceMode,
            signPreview: practiceEditor.getSignPreviewState(),
          })
        );
      }
      return "continue";

    case "more_actions":
      openOverlay("more");
      return "stop";

    case "menu":
      openOverlay("menu");
      return "stop";

    case "format_menu":
      openOverlay("format");
      return "stop";

    case "adaptive_menu":
      openOverlay("adaptive");
      return "stop";

    case "toggle_bold":
    case "toggle_italic":
    case "toggle_underline": {
      editor.toggleStyle(item.cmd.replace("toggle_", ""));
      renderEditor();
      updateFormatOverlaySummary();
      const rows = buildFormatMenuRows(editor.getActiveStyle());
      overlayGrid = renderGrid(dom.formatRows, rows, {
        isOverlay: true,
        onClick: (it, r, c) => handleSelectItem(it, { row: r, col: c, selectionId: null, fromCaregiverClick: true }),
      });
      overlayScanner?.setRows(rows);
      return "continue";
    }

    case "apply_last_word":
      if (!editor.applyStyleToLastWord()) showFeedback("আগে একটি শব্দ লিখুন।", true);
      else {
        renderEditor();
        showFeedback("শেষ শব্দে ফরম্যাট দেওয়া হয়েছে।");
      }
      return "continue";

    case "clear_format": {
      editor.clearAllFormatting();
      renderEditor();
      updateFormatOverlaySummary();
      const rows = buildFormatMenuRows(editor.getActiveStyle());
      overlayGrid = renderGrid(dom.formatRows, rows, {
        isOverlay: true,
        onClick: (it, r, c) => handleSelectItem(it, { row: r, col: c, selectionId: null, fromCaregiverClick: true }),
      });
      overlayScanner?.setRows(rows);
      showFeedback("ফরম্যাট সাধারণ করা হয়েছে।");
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
      closeOverlay({ resumeWrite: false });
      switchTab("write");
      showFeedback("লিখুন পাতায় ১০টি অক্ষর বা শব্দ নির্বাচন করুন।", false, { icon: "clock" });
      return "navigate";

    case "toggle_adaptive": {
      if (!settings.baseline) {
        showFeedback("আগে বেসলাইন মাপুন (১০টি নির্বাচন)।", true);
        return "continue";
      }
      const nextOn = adaptive.setEnabled(!adaptive.enabled);
      settings = saveSettings({ ...settings, adaptiveEnabled: nextOn });
      applyVisualSettings(settings);
      updateAdaptiveOverlaySummary();
      if (activeOverlay === "adaptive") {
        const rows = buildAdaptiveMenuRows({ hasBaseline: true, enabled: nextOn, calibrating: adaptive.calibrating });
        overlayGrid = renderGrid(dom.adaptiveRows, rows, {
          isOverlay: true,
          onClick: (it, r, c) => handleSelectItem(it, { row: r, col: c, selectionId: null, fromCaregiverClick: true }),
        });
        overlayScanner?.setRows(rows);
      }
      showFeedback(nextOn ? "স্বয়ংক্রিয় গতি চালু হয়েছে।" : "স্বয়ংক্রিয় গতি বন্ধ হয়েছে।");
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
      showFeedback("গতি ১.০ সেকেন্ডে রিসেট হয়েছে।");
      return "continue";
    }

    case "dwell_faster": {
      const minB = Number(settings.patientMinDwell) || 800;
      const maxB = Number(settings.patientMaxDwell) || 2500;
      const nextDwell = computePatientStepDwell(settings.dwellMs, "faster", minB, maxB);
      if (nextDwell === settings.dwellMs) {
        showFeedback("এটাই সবচেয়ে তাড়াতাড়ি");
      } else {
        logger.log("dwell_changed", { dwellMs: nextDwell, note: `settings_from=${settings.dwellMs}` });
        updateSettings({ dwellMs: nextDwell });
      }
      return "continue";
    }

    case "dwell_slower": {
      const minB = Number(settings.patientMinDwell) || 800;
      const maxB = Number(settings.patientMaxDwell) || 2500;
      const nextDwell = computePatientStepDwell(settings.dwellMs, "slower", minB, maxB);
      if (nextDwell === settings.dwellMs) {
        showFeedback("এটাই সবচেয়ে ধীর");
      } else {
        logger.log("dwell_changed", { dwellMs: nextDwell, note: `settings_from=${settings.dwellMs}` });
        updateSettings({ dwellMs: nextDwell });
      }
      return "continue";
    }

    case "kbd_size_down": {
      if (settings.kbdFontSize <= 18 && settings.editorFontSize <= 18) {
        showFeedback("এটাই সবচেয়ে ছোট");
      } else {
        const nextKbd = Math.max(18, settings.kbdFontSize - 4);
        const nextEd = Math.max(18, settings.editorFontSize - 4);
        updateSettings({ kbdFontSize: nextKbd, editorFontSize: nextEd });
      }
      return "continue";
    }

    case "kbd_size_up": {
      if (settings.kbdFontSize >= 44 && settings.editorFontSize >= 48) {
        showFeedback("এটাই সবচেয়ে বড়");
      } else {
        const nextKbd = Math.min(44, settings.kbdFontSize + 4);
        const nextEd = Math.min(48, settings.editorFontSize + 4);
        updateSettings({ kbdFontSize: nextKbd, editorFontSize: nextEd });
      }
      return "continue";
    }

    case "toggle_sound_feedback":
      updateSettings({ soundFeedback: !settings.soundFeedback });
      return "continue";

    case "toggle_auto_speak":
      updateSettings({ autoSpeakWord: !settings.autoSpeakWord });
      return "continue";

    case "cycle_app_theme":
      updateSettings({ appTheme: cycleOption(settings.appTheme, Object.keys(APP_THEMES)) });
      return "continue";

    case "cycle_hl_theme":
      updateSettings({ highlightTheme: cycleOption(settings.highlightTheme, Object.keys(HIGHLIGHT_THEMES)) });
      return "continue";

    case "test_voice": {
      const res = tts.speak("সহায় বাংলা ভয়েস পরীক্ষা");
      if (!res.ok) showFeedback(res.message, res.reason === "unavailable" || res.reason === "error");
      else showFeedback("ভয়েস পরীক্ষা চলছে…", false, { icon: "volume" });
      return "continue";
    }

    case "clear_prompt":
      if (editor.isEmpty()) {
        showFeedback("লেখার ঘর ইতিমধ্যে খালি।");
        return "continue";
      }
      openOverlay("confirm");
      return "stop";

    case "cancel_clear":
    case "close_menu":
    case "close_overlay":
      closeOverlay({ resumeWrite: true });
      return "navigate";

    case "confirm_clear":
      editor.clearAll();
      lastWriteWordPrev = "";
      writeKarPage = 0;
      renderEditor();
      refreshSuggestions({ immediateRow0: true, immediateGrid: Boolean(meta.fromCaregiverClick) });
      closeOverlay({ resumeWrite: true });
      showFeedback("সব লেখা মুছে ফেলা হয়েছে।");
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

function updateFormatOverlaySummary() {
  if (!dom.formatPreviewLine) return;
  const st = editor.getActiveStyle();
  const names = [st.bold && "Bold", st.italic && "Italic", st.underline && "Underline"].filter(Boolean);
  dom.formatPreviewLine.textContent = names.length
    ? `সক্রিয় ধরন: ${names.join(" + ")}`
    : "কোনো বিশেষ ফরম্যাট চালু নেই।";
}

function updateAdaptiveOverlaySummary() {
  if (!dom.adaptiveOverlayDesc) return;
  if (adaptive.calibrating) {
    dom.adaptiveOverlayDesc.textContent = `বেসলাইন চলছে: ${toBnDigits(adaptive.calibrationSamples.length)}/১০ সম্পন্ন।`;
  } else if (settings.baseline) {
    dom.adaptiveOverlayDesc.textContent = `বেসলাইন প্রস্তুত (মধ্যক ${toBnDigits((settings.baseline.baseSelMs / 1000).toFixed(1))} সে.)।`;
  } else {
    dom.adaptiveOverlayDesc.textContent = "শুরুতে বন্ধ থাকে। আগে স্থির গতিতে ১০টি নির্বাচন মাপতে হবে।";
  }
}

const writeScanner = new Scanner({
  rows: [],
  ui: createScannerUI(() => writeGrid, true),
  onSelect: handleSelectItem,
  onBeforeStart: () => {
    if (pendingGridRebuild) rebuildWriteKeyboard({ restart: false });
    else if (pendingRow0Render) {
      renderSuggestionRowDOM(currentSuggestions);
      pendingRow0Render = false;
    }
  },
  dwell: settings.dwellMs,
  settleMs: 450,
  logger,
});

function openOverlay(kind) {
  closeAccountPopover({ resumeScan: false });
  [dom.overlayMenu, dom.overlayMore, dom.overlayPain, dom.overlayConfirm, dom.overlayFormat, dom.overlayAdaptive].forEach(
    (el) => el?.classList.add("is-hidden")
  );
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

  let rows, container, backdrop;
  if (kind === "menu") {
    rows = buildMenuRows(currentTab); container = dom.menuRows; backdrop = dom.overlayMenu;
  } else if (kind === "more") {
    rows = buildMoreActionsRows(); container = dom.moreRows; backdrop = dom.overlayMore;
  } else if (kind === "pain") {
    if (dom.painBodymapMount && !dom.painBodymapMount.querySelector(".bm-dual-wrap")) {
      dom.painBodymapMount.innerHTML = buildCleanBodyMapSvgMarkup();
    }
    if (dom.painOverlayCard) dom.painOverlayCard.dataset.painStep = painStep;
    dom.painCountdownPanel?.classList.toggle("is-hidden", painStep !== "countdown");

    if (painStep === "countdown" && pendingPainAlert) {
      if (dom.painOverlayTitle) dom.painOverlayTitle.textContent = "পাঠানো হচ্ছে";
      if (dom.painStepBadge) dom.painStepBadge.textContent = "";
      if (dom.painCountdownText) dom.painCountdownText.textContent = pendingPainAlert.sentence;
      rows = buildPainCancelRows();
      highlightBodyParts(dom.painBodymapMount, []);
    } else if (painStep === "level" && selectedPainPart) {
      const partLoc = getPainPartLocative(selectedPainPart) || getPainPartLabel(selectedPainPart);
      if (dom.painOverlayTitle) dom.painOverlayTitle.textContent = `${partLoc} কতটা ব্যথা?`;
      if (dom.painStepBadge) dom.painStepBadge.textContent = "ধাপ ২/২";
      rows = buildPainLevelRows(selectedPainPart);
      highlightBodyPart(dom.painBodymapMount, selectedPainPart);
    } else {
      painStep = "part";
      if (dom.painOverlayCard) dom.painOverlayCard.dataset.painStep = "part";
      if (dom.painOverlayTitle) dom.painOverlayTitle.textContent = "কোথায় ব্যথা করছে?";
      if (dom.painStepBadge) dom.painStepBadge.textContent = "ধাপ ১/২";
      rows = buildPainLocationRows();
      highlightBodyParts(dom.painBodymapMount, []);
    }
    container = dom.painRows; backdrop = dom.overlayPain;
  } else if (kind === "confirm") {
    rows = buildClearConfirmRows(); container = dom.confirmRows; backdrop = dom.overlayConfirm;
  } else if (kind === "format") {
    updateFormatOverlaySummary();
    rows = buildFormatMenuRows(editor.getActiveStyle()); container = dom.formatRows; backdrop = dom.overlayFormat;
  } else {
    updateAdaptiveOverlaySummary();
    rows = buildAdaptiveMenuRows({ hasBaseline: Boolean(settings.baseline), enabled: adaptive.enabled, calibrating: adaptive.calibrating });
    container = dom.adaptiveRows; backdrop = dom.overlayAdaptive;
  }

  backdrop.classList.remove("is-hidden");
  overlayGrid = renderGrid(container, rows, {
    isOverlay: true,
    onClick: (item, r, c) => {
      if (item.cmd === "cancel_pain_send") {
        cancelPainCountdown();
        return;
      }
      if (!caregiverMode) {
        showFeedback("সরাসরি চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
        return;
      }
      handleSelectItem(item, { row: r, col: c, selectionId: null, fromCaregiverClick: true });
    },
  });

  overlayScanner = new Scanner({
    rows,
    ui: createScannerUI(() => overlayGrid, false),
    onSelect: handleSelectItem,
    onBeforeStart: () => {
      if (pendingOverlayRows) {
        const target = pendingOverlayRows.kind === "format" ? dom.formatRows : dom.adaptiveRows;
        overlayGrid = renderGrid(target, pendingOverlayRows.rows, {
          isOverlay: true,
          onClick: (item, r, c) => handleSelectItem(item, { row: r, col: c, selectionId: null, fromCaregiverClick: true }),
        });
        pendingOverlayRows = null;
      }
    },
    dwell: settings.dwellMs,
    settleMs: 320,
    logger,
  });
  if (!caregiverMode && !flashBlocking && !(kind === "pain" && painStep === "countdown")) {
    overlayScanner.start();
  }
}

function closeOverlay({ resumeWrite = true } = {}) {
  clearPainCountdownTimers();
  if (overlayScanner) {
    overlayScanner.destroy();
    overlayScanner = null;
  }
  pendingOverlayRows = null;
  painStep = "part";
  [dom.overlayMenu, dom.overlayMore, dom.overlayPain, dom.overlayConfirm, dom.overlayFormat, dom.overlayAdaptive].forEach(
    (el) => el?.classList.add("is-hidden")
  );
  activeOverlay = null;
  if (resumeWrite && currentTab === "write" && !caregiverMode && !flashBlocking) writeScanner.start();
  else if (currentTab !== "write" && tabScanner && !caregiverMode && !flashBlocking) tabScanner.start();
}

function buildActiveTabView(tabId) {
  let rows = [];
  if (tabId === "phrases") {
    refreshTopPhrasesSnapshot();
    rows = rebuildPhraseBoard();
  } else if (tabId === "settings") {
    preloadFirebase();
    syncCaregiverControls(dom, settings, personalModel);
    populateVoiceSelect(dom, tts, settings.voiceURI);
    const built = renderPatientSettingsDOM(dom.settingsScanRows, settings, onPatientSettingClick);
    tabGrid = built.grid;
    rows = built.rows;
  } else if (tabId === "help") {
    rows = buildHelpRows();
    tabGrid = renderInlineNavRow(dom.helpScanRows, rows[0], (item, r, c) => {
      if (!caregiverMode) {
        showFeedback("সরাসরি চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
        return;
      }
      handleSelectItem(item, { row: r, col: c, selectionId: null, fromCaregiverClick: true });
    });
  } else if (tabId === "practice") {
    populatePracticeControls();
    practiceSuggestions =
      practiceMode === "frequency_prediction"
        ? suggestLocal(practiceEditor.getPrefix(), practiceEditor.getPrevWord(), lexicon.words, lexicon.bigram, 5)
        : [];
    const signPreview = practiceEditor.getSignPreviewState();
    lastPracticeSig = getPracticeStructSignature(signPreview);
    rows = buildPracticeRows({
      page: practicePage,
      karPage: practiceKarPage,
      suggestions: practiceSuggestions,
      layoutMode: practiceMode,
      signPreview,
    });
    tabGrid = renderGrid(dom.practiceKeyboardRows, rows, {
      isWrite: true,
      signPreview,
      onClick: (item, r, c) => {
        if (!caregiverMode) {
          showFeedback("সরাসরি চাপতে ‘পরিচর্যাকারী’ মোড চালু করুন।");
          return;
        }
        handleSelectItem(item, { row: r, col: c, selectionId: null, fromCaregiverClick: true });
      },
    });
    renderPracticeDisplay();
  }
  pendingTabRebuild = false;
  return rows;
}

function switchTab(tabId) {
  currentTab = tabId;
  if (dom.pageTitle) dom.pageTitle.textContent = PAGE_TITLES[tabId] || "সহায়";
  dom.tabs.forEach((btn) => btn.classList.toggle("is-active", btn.dataset.tab === tabId));
  Object.entries(dom.views).forEach(([id, el]) => el.classList.toggle("is-active", id === tabId));

  if (tabScanner) {
    tabScanner.destroy();
    tabScanner = null;
  }
  pendingTabRebuild = false;

  if (tabId === "write") {
    logger.setLayoutMode("frequency_prediction");
    logger.setTargetSentence("");
    if (!caregiverMode && !activeOverlay) writeScanner.start();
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
        ui: createScannerUI(() => tabGrid, true),
        onSelect: handleSelectItem,
        onBeforeStart: () => {
          if (pendingTabRebuild) tabScanner?.setRows(buildActiveTabView(currentTab));
        },
        dwell: settings.dwellMs,
        settleMs: 450,
        logger,
      });
      if (!caregiverMode && !activeOverlay) tabScanner.start();
    }
  }
}

function setCaregiverMode(enabled) {
  caregiverMode = Boolean(enabled);
  document.body.dataset.mode = caregiverMode ? "caregiver" : "switch";
  dom.btnCaregiverToggle?.classList.toggle("is-caregiver-on", caregiverMode);
  dom.btnCaregiverToggle?.setAttribute("aria-pressed", String(caregiverMode));
  dom.bannerCaregiver?.classList.toggle("is-hidden", !caregiverMode);
  setStatusUI(caregiverMode ? "পরিচর্যাকারী মোড চালু" : "আলো পছন্দের জায়গায় এলে সুইচ চাপুন", caregiverMode ? "pause" : "scan");
  if (currentTab === "phrases") {
    renderCaregiverPhraseEditor({
      dom,
      categories: phraseCategories,
      activeCatId: activePhraseCatId,
      caregiverMode,
      onSavePhrase: (catId, id, txt) => {
        if (!txt) return;
        phraseCategories = savePhrases(updatePhraseInCategory(phraseCategories, catId, id, txt));
        scheduleCloudPhrasesPush();
        rebuildPhraseBoard();
      },
      onDeletePhrase: (catId, p) => {
        phraseCategories = savePhrases(deletePhraseFromCategory(phraseCategories, catId, p.id));
        scheduleCloudPhrasesPush();
        rebuildPhraseBoard();
      },
    });
  }
  if (caregiverMode) {
    writeScanner.pause();
    overlayScanner?.pause();
    tabScanner?.pause();
    dom.bannerPaused.classList.add("is-hidden");
    dom.bannerAsleep.classList.add("is-hidden");
  } else {
    if (activeOverlay && overlayScanner) overlayScanner.start();
    else if (currentTab === "write") writeScanner.start();
    else if (tabScanner) tabScanner.start();
  }
}

function getActiveScanner() {
  if (activeOverlay && overlayScanner) return overlayScanner;
  if (currentTab === "write") return writeScanner;
  return tabScanner || null;
}

function isMobileNoticeVisible() {
  if (document.body.classList.contains("mobile-notice-dismissed")) return false;
  return window.matchMedia?.("(max-width: 640px) and (orientation: portrait)")?.matches || false;
}

function dismissMobileNotice() {
  document.body.classList.add("mobile-notice-dismissed");
  try { sessionStorage.setItem("sahay_mobile_ok", "1"); } catch {}
  if (!caregiverMode && !activeOverlay) getActiveScanner()?.resume();
}

function isWelcomeGuideVisible() {
  return Boolean(dom.overlayWelcomeGuide && !dom.overlayWelcomeGuide.classList.contains("is-hidden"));
}

function dismissWelcomeGuide({ resume = true } = {}) {
  dom.overlayWelcomeGuide?.classList.add("is-hidden");
  try { localStorage.setItem("sahay_guide_seen_v1", "1"); } catch {}
  if (resume && !caregiverMode && !activeOverlay && !isMobileNoticeVisible()) getActiveScanner()?.resume();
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
  dom.cgPanels.forEach((panel) => panel.classList.toggle("is-active", panel.dataset.cgPanel === tabKey));
}

// Global USB HID Single-Switch Listener
window.addEventListener("keydown", (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
  if (e.code === "Escape" && isAccountPopoverOpen()) {
    e.preventDefault(); closeAccountPopover({ resumeScan: true }); return;
  }
  if (e.code === "Escape" && isWelcomeGuideVisible()) {
    e.preventDefault(); dismissWelcomeGuide(); return;
  }
  if (e.code === "Escape" && activeOverlay === "pain" && painStep === "countdown") {
    e.preventDefault(); cancelPainCountdown(); return;
  }
  if (e.code === "Escape" && activeOverlay) {
    e.preventDefault(); closeOverlay({ resumeWrite: true }); return;
  }
  if (activeOverlay === "pain" && painStep === "countdown" && e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) cancelPainCountdown();
    return;
  }
  if (document.body.dataset.mode === "caregiver") return;
  if (flashBlocking) {
    if (e.code === "Space" || e.code === "Enter") e.preventDefault();
    return;
  }
  if (isMobileNoticeVisible()) {
    if ((e.code === "Space" || e.code === "Enter") && !e.repeat) { e.preventDefault(); dismissMobileNotice(); }
    return;
  }
  if (isWelcomeGuideVisible()) {
    if ((e.code === "Space" || e.code === "Enter") && !e.repeat) { e.preventDefault(); dismissWelcomeGuide(); }
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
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
  } else if (e.code === "Backspace" && !activeOverlay && (currentTab === "write" || currentTab === "practice")) {
    e.preventDefault();
    if (e.repeat) return;
    const sc = getActiveScanner();
    const sugRowIdx = currentTab === "write" ? 1 : 0;
    const canSync = !(sc && sc.r === sugRowIdx);
    if (currentTab === "practice") {
      practiceEditor.backspace();
      practiceKarPage = 0;
      renderPracticeDisplay();
      refreshPracticeSuggestions({ immediateRow0: canSync, immediateGrid: sc && !sc.paused && !sc.asleep ? "restart" : true });
    } else {
      editor.backspace();
      writeKarPage = 0;
      renderEditor();
      refreshSuggestions({ immediateRow0: canSync, immediateGrid: sc && !sc.paused && !sc.asleep ? "restart" : true });
    }
    updateLogCount();
  }
});

window.addEventListener("blur", () => { if (!caregiverMode) getActiveScanner()?.pause("window_blur"); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    flushPendingNgramsNow();
    if (!caregiverMode) getActiveScanner()?.pause("tab_hidden");
  }
});
window.addEventListener("focus", () => {
  if (!caregiverMode && getActiveScanner()?.paused) getActiveScanner().ui.showPaused("focus_returned");
});

// Event Wiring
dom.tabs.forEach((btn) => btn.addEventListener("click", () => { closeOverlay({ resumeWrite: false }); switchTab(btn.dataset.tab); btn.blur(); }));
dom.cgTabs.forEach((btn) => btn.addEventListener("click", () => { switchCaregiverTab(btn.dataset.cgTab); if (btn.dataset.cgTab === "account") preloadFirebase(); btn.blur(); }));

document.querySelectorAll(".btn-preset").forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = SETTINGS_PRESETS[btn.dataset.preset];
    if (!preset) return;
    updateSettings({ ...preset.patch }, { rebuildScanGrid: false });
    showFeedback(`“${preset.label}” প্রিসেট চালু হয়েছে।`, false, { icon: "check" });
    btn.blur();
  });
});

function bindSettingControl(el, getPatch) {
  if (!el) return;
  el.addEventListener("change", () => { updateSettings(getPatch(el)); if (!caregiverMode) el.blur(); });
  if (el.type === "range") el.addEventListener("input", () => updateSettings(getPatch(el)));
}
bindSettingControl(dom.setAppTheme, (el) => ({ appTheme: el.value }));
bindSettingControl(dom.setWriteLayout, (el) => ({ writeLayout: el.value }));
bindSettingControl(dom.setBoardMode, (el) => ({ boardMode: el.value }));
bindSettingControl(dom.setSoundFeedback, (el) => ({ soundFeedback: el.value === "true" }));
bindSettingControl(dom.setAutoSpeak, (el) => ({ autoSpeakWord: el.value === "true" }));
bindSettingControl(dom.setTimeAware, (el) => ({ timeAwareEnabled: el.value === "true" }));
bindSettingControl(dom.setGeminiEnabled, (el) => ({ geminiEnabled: el.value === "true" }));
bindSettingControl(dom.setKbdFont, (el) => ({ kbdFont: el.value }));
bindSettingControl(dom.setKbdSize, (el) => ({ kbdFontSize: Number(el.value) }));
bindSettingControl(dom.setEditorFont, (el) => ({ editorFont: el.value }));
bindSettingControl(dom.setEditorSize, (el) => ({ editorFontSize: Number(el.value) }));
bindSettingControl(dom.setDwell, (el) => ({ dwellMs: Number(el.value) }));
bindSettingControl(dom.setMinDwell, (el) => ({ patientMinDwell: Number(el.value) }));
bindSettingControl(dom.setMaxDwell, (el) => ({ patientMaxDwell: Number(el.value) }));
bindSettingControl(dom.setPainCancelSec, (el) => ({ painCancelSec: Number(el.value) }));
bindSettingControl(dom.setHlTheme, (el) => ({ highlightTheme: el.value }));
bindSettingControl(dom.setHlSize, (el) => ({ highlightSize: el.value }));
bindSettingControl(dom.setSessionLabel, (el) => ({ sessionLabel: el.value }));
bindSettingControl(dom.setVoice, (el) => ({ voiceURI: el.value }));

dom.btnCgAdaptive?.addEventListener("click", () => { openOverlay("adaptive"); dom.btnCgAdaptive.blur(); });
dom.btnCgTestSwitch?.addEventListener("click", () => {
  switchTestCount++;
  if (dom.switchTestBadge) dom.switchTestBadge.textContent = `সুইচ পরীক্ষা: ${toBnDigits(switchTestCount)} বার`;
  showFeedback(`সুইচ কাজ করছে (${toBnDigits(switchTestCount)} বার)।`, false, { icon: "check" });
  dom.btnCgTestSwitch.blur();
});
dom.btnCgTestVoice?.addEventListener("click", () => {
  const res = tts.speak("সহায় বাংলা ভয়েস পরীক্ষা");
  if (!res.ok) showFeedback(res.message, true);
  else showFeedback("ভয়েস পরীক্ষা চলছে…", false, { icon: "volume" });
  dom.btnCgTestVoice.blur();
});

dom.btnAddPhrase?.addEventListener("click", () => {
  const txt = dom.inputNewPhrase.value.trim();
  if (!txt) return;
  phraseCategories = savePhrases(addPhraseToCategory(phraseCategories, activePhraseCatId, txt));
  scheduleCloudPhrasesPush();
  dom.inputNewPhrase.value = "";
  rebuildPhraseBoard();
  showFeedback(`যোগ হয়েছে: "${txt}"`, false, { icon: "check" });
});

dom.btnResetPhrases?.addEventListener("click", async () => {
  if (!window.confirm("সব পরিবর্তিত ফ্রেজ মুছে ডিফল্ট ফ্রেজ ফিরিয়ে আনতে চান?")) return;
  try {
    phraseCategories = await resetDefaultPhrases();
    scheduleCloudPhrasesPush();
    rebuildPhraseBoard();
    showFeedback("ডিফল্ট ফ্রেজ ফিরিয়ে আনা হয়েছে।");
  } catch {
    showFeedback("ফ্রেজ ফিরিয়ে আনতে সমস্যা হয়েছে।", true);
  }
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

dom.practiceModeSelect?.addEventListener("change", () => {
  practiceMode = dom.practiceModeSelect.value;
  resetPracticeTrial();
  tabScanner?.setRows(buildActiveTabView("practice"));
  if (!caregiverMode) tabScanner?.start();
  dom.practiceModeSelect.blur();
});
dom.practiceSentenceSelect?.addEventListener("change", () => {
  practiceSentenceIdx = Number(dom.practiceSentenceSelect.value) || 0;
  resetPracticeTrial();
  tabScanner?.setRows(buildActiveTabView("practice"));
  dom.practiceSentenceSelect.blur();
});
dom.btnRunCoverage?.addEventListener("click", () => {
  const cov = verifySentenceCoverage(COVERAGE_20_SENTENCES, Editor);
  if (dom.practiceResultBanner && dom.practiceResultText) {
    dom.practiceResultText.textContent = cov.allSupported
      ? `কভারেজ সফল (${toBnDigits(cov.sentenceCount)}/${toBnDigits(cov.sentenceCount)}): পেজ ১-এ ${toBnDigits(cov.page1SharePct)}%`
      : `বাদ পড়া অক্ষর: ${toBnDigits(cov.missingChars.length)}টি`;
    dom.practiceResultBanner.classList.remove("is-hidden");
  }
  dom.btnRunCoverage.blur();
});

dom.btnCaregiverToggle?.addEventListener("click", () => { setCaregiverMode(!caregiverMode); dom.btnCaregiverToggle.blur(); });
dom.btnExitCaregiver?.addEventListener("click", () => { setCaregiverMode(false); dom.btnExitCaregiver.blur(); });
dom.btnResumeBanner?.addEventListener("click", () => { getActiveScanner()?.resume(); dom.btnResumeBanner.blur(); });
dom.btnWakeBanner?.addEventListener("click", () => { getActiveScanner()?.start(); dom.btnWakeBanner.blur(); });
dom.btnSimSwitch?.addEventListener("click", () => {
  if (caregiverMode) { showFeedback("সুইচ চালাতে রোগীর মোডে ফিরুন।", true); return; }
  const sc = getActiveScanner();
  if (sc && !sc.settling) playSwitchSound(true);
  sc?.onSwitch();
  updateLogCount();
  dom.btnSimSwitch.blur();
});

dom.pillBold?.addEventListener("click", () => { editor.toggleStyle("bold"); renderEditor(); dom.pillBold.blur(); });
dom.pillItalic?.addEventListener("click", () => { editor.toggleStyle("italic"); renderEditor(); dom.pillItalic.blur(); });
dom.pillUnderline?.addEventListener("click", () => { editor.toggleStyle("underline"); renderEditor(); dom.pillUnderline.blur(); });
dom.btnApplyLastWord?.addEventListener("click", () => {
  if (!editor.applyStyleToLastWord()) showFeedback("আগে একটি শব্দ লিখুন।", true);
  else { renderEditor(); showFeedback("শেষ শব্দে ফরম্যাট দেওয়া হয়েছে।"); }
  dom.btnApplyLastWord.blur();
});
dom.btnExportPdf?.addEventListener("click", () => { handleExportPdf(); dom.btnExportPdf.blur(); });
dom.btnExportDocx?.addEventListener("click", () => { handleExportDocx(); dom.btnExportDocx.blur(); });
dom.btnExportCsv?.addEventListener("click", () => { triggerCsvDownload(); dom.btnExportCsv.blur(); });
dom.btnExportCsvToolbar?.addEventListener("click", () => { triggerCsvDownload(); dom.btnExportCsvToolbar.blur(); });
dom.statusAdaptive?.addEventListener("click", () => { openOverlay("adaptive"); dom.statusAdaptive.blur(); });
dom.btnReplayGuide?.addEventListener("click", () => { openWelcomeGuide(); dom.btnReplayGuide.blur(); });
dom.btnGuideStart?.addEventListener("click", () => { dismissWelcomeGuide(); dom.btnGuideStart.blur(); });
dom.btnGuideSkip?.addEventListener("click", () => { dismissWelcomeGuide(); dom.btnGuideSkip.blur(); });

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  } catch {
    showFeedback("এই ব্রাউজারে পূর্ণ স্ক্রিন চালু করা যায়নি।", true);
  }
  const isFs = Boolean(document.fullscreenElement);
  dom.btnFullscreen?.classList.toggle("is-active", isFs);
  if (dom.btnFullscreenSettings) dom.btnFullscreenSettings.textContent = isFs ? "পূর্ণ স্ক্রিন বন্ধ" : "পূর্ণ স্ক্রিন";
}
dom.btnFullscreen?.addEventListener("click", () => { toggleFullscreen(); dom.btnFullscreen.blur(); });
dom.btnFullscreenSettings?.addEventListener("click", () => { toggleFullscreen(); dom.btnFullscreenSettings.blur(); });

// Google Auth & Cloud Sync (direct popup login + inline account popover + clear my history)
async function handleDirectGoogleLogin(triggerBtn) {
  if (triggerBtn) triggerBtn.disabled = true;
  if (triggerBtn === dom.btnAuthHeader && !currentUser) {
    setInlineIconLabel(dom.btnAuthHeader, "user", "লগইন হচ্ছে…", 15);
  }
  try {
    const res = await signInWithGoogle();
    if (res?.redirected) {
      updateAccountUI("Google লগইন পেজে নেওয়া হচ্ছে…");
    } else if (res?.user) {
      await syncAfterLogin(res.user);
      subscribeAuthIfHinted((u) => {
        if (u && (!currentUser || currentUser.uid !== u.uid)) syncAfterLogin(u);
        else if (!u && currentUser) { currentUser = null; updateAccountUI(); }
      }, { force: true });
    }
  } catch (err) {
    const isCancel = String(err?.code || "").includes("popup-closed-by-user");
    const msg = formatFirebaseErrorBn(err);
    updateAccountUI(msg, !isCancel);
    showFeedback(msg, !isCancel, { durationMs: 4000 });
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.blur();
    }
    if (triggerBtn === dom.btnAuthHeader && !currentUser) {
      updateAccountUI();
    }
  }
}

async function handleClearMyData() {
  clearTimeout(cloudSyncTimer);
  clearTimeout(settingsSyncTimer);
  clearTimeout(phrasesSyncTimer);

  let cloudNote = "";
  if (currentUser?.uid) {
    try {
      await clearUserCloudData(currentUser.uid);
      cloudNote = " (ক্লাউড ও স্থানীয় উভয়)";
    } catch {
      cloudNote = " (স্থানীয় মুছেছে; ক্লাউড মুছতে ইন্টারনেট/অনুমতি লাগবে)";
    }
  }

  personalModel = savePersonalModel(createEmptyModel());
  pendingNgramDelta = savePendingDelta(createEmptyModel());
  usageData = clearUsageData();
  sessionTopPhrases = [];
  geminiCache.clear();
  logger.clear();
  updateLogCount();
  editor.clearAll();
  lastWriteWordPrev = "";
  writeKarPage = 0;
  renderEditor();
  try {
    phraseCategories = await resetDefaultPhrases();
    if (currentTab === "phrases") rebuildPhraseBoard();
  } catch {}

  dom.acctPopConfirm?.classList.add("is-hidden");
  dom.cgClearConfirm?.classList.add("is-hidden");
  refreshSuggestions({ immediateRow0: true, immediateGrid: currentTab === "write" });
  closeAccountPopover({ resumeScan: true });
  updateAccountUI();
  showFeedback(`শুধু আপনার ডেটা ও হিস্ট্রি মুছে ফেলা হয়েছে${cloudNote}।`, false, { icon: "check", durationMs: 4200 });
}

dom.btnAuthHeader?.addEventListener("pointerenter", () => preloadFirebase(), { passive: true });
dom.btnAuthHeader?.addEventListener("click", async (e) => {
  e.stopPropagation();
  // Already signed in: ALWAYS open the Account Popover (never go to login page!)
  if (currentUser || cachedAuthProfile) {
    if (isAccountPopoverOpen()) {
      closeAccountPopover({ resumeScan: true });
    } else {
      openAccountPopover();
      // If still restoring from IndexedDB, confirm session quietly in background
      if (!currentUser) {
        const realUser = await resolveCurrentAuthUser().catch(() => null);
        authRestoring = false;
        if (realUser) {
          syncAfterLogin(realUser);
        } else {
          cachedAuthProfile = null;
          clearCachedAuthProfile();
          closeAccountPopover({ resumeScan: false });
          updateAccountUI();
        }
      }
    }
    dom.btnAuthHeader.blur();
    return;
  }
  // Restoring session (hint set, profile missing): verify before ever opening Google login!
  if (authRestoring || hasAuthSessionHint()) {
    const realUser = await resolveCurrentAuthUser().catch(() => null);
    authRestoring = false;
    if (realUser) {
      await syncAfterLogin(realUser);
      openAccountPopover();
      dom.btnAuthHeader.blur();
      return;
    }
    updateAccountUI();
  }
  handleDirectGoogleLogin(dom.btnAuthHeader);
});

document.addEventListener("click", (e) => {
  if (!isAccountPopoverOpen()) return;
  if (dom.authAnchor && !dom.authAnchor.contains(e.target)) {
    closeAccountPopover({ resumeScan: true });
  }
});

dom.btnPopSync?.addEventListener("click", async () => {
  const user = currentUser || (await resolveCurrentAuthUser().catch(() => null));
  if (!user) { closeAccountPopover({ resumeScan: true }); return; }
  currentUser = user;
  dom.btnPopSync.disabled = true;
  try {
    await flushPendingNgramsNow();
    await syncAfterLogin(user);
  } finally {
    dom.btnPopSync.disabled = false;
    closeAccountPopover({ resumeScan: true });
  }
});
dom.btnPopSettings?.addEventListener("click", () => {
  closeAccountPopover({ resumeScan: false });
  closeOverlay({ resumeWrite: false });
  switchTab("settings");
  switchCaregiverTab("account");
  if (!caregiverMode) setCaregiverMode(true);
});
dom.btnPopClear?.addEventListener("click", () => {
  dom.acctPopConfirm?.classList.remove("is-hidden");
});
dom.btnPopClearCancel?.addEventListener("click", () => {
  dom.acctPopConfirm?.classList.add("is-hidden");
});
dom.btnPopClearConfirm?.addEventListener("click", () => {
  dom.btnPopClearConfirm.disabled = true;
  handleClearMyData().finally(() => { dom.btnPopClearConfirm.disabled = false; });
});
dom.btnPopLogout?.addEventListener("click", async () => {
  await flushPendingNgramsNow();
  await signOutAccount();
  currentUser = null;
  cachedAuthProfile = null;
  authRestoring = false;
  closeAccountPopover({ resumeScan: true });
  updateAccountUI();
  showFeedback("লগআউট সম্পন্ন — অতিথি মোডে চলছে।");
});

dom.btnGoogleLogin?.addEventListener("pointerenter", () => preloadFirebase(), { passive: true });
dom.btnGoogleLogin?.addEventListener("click", () => handleDirectGoogleLogin(dom.btnGoogleLogin));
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
  cachedAuthProfile = null;
  authRestoring = false;
  updateAccountUI();
  showFeedback("লগআউট সম্পন্ন — অতিথি মোডে চলছে।");
  dom.btnGoogleLogout.blur();
});
function syncTelegramUI(noteMsg = "", isError = false) {
  if (dom.inputTelegramCode && document.activeElement !== dom.inputTelegramCode) {
    dom.inputTelegramCode.value = telegramCode || "";
  }
  if (dom.telegramStatusPill) {
    dom.telegramStatusPill.textContent = telegramCode ? "সংযুক্ত" : "সংযুক্ত নয়";
  }
  dom.btnTelegramRemove?.classList.toggle("is-hidden", !telegramCode);
  if (dom.telegramFeedbackNote && noteMsg) {
    dom.telegramFeedbackNote.classList.toggle("is-error", isError);
    dom.telegramFeedbackNote.textContent = noteMsg;
  }
}

async function dispatchTelegramCall({ type = "call", test = false, painPart = "", painLevel = "" } = {}) {
  if (!telegramCode) {
    if (test) {
      const msg = "আগে @sahay_call_bot থেকে পাওয়া কোডটি লিখে সংরক্ষণ করুন।";
      syncTelegramUI(msg, true);
      showFeedback(msg, true);
    }
    return { ok: false, reason: "no_code" };
  }
  const res = await sendPhoneCall({ code: telegramCode, type, test, painPart, painLevel });
  if (res.ok) {
    updateCallStatusPill(true, new Date());
    const okMsg = "ফোনে ডাক পাঠানো হয়েছে";
    if (test) syncTelegramUI("পরীক্ষামূলক ডাক পাঠানো হয়েছে — ফোনে Telegram চেক করুন।", false);
    showFeedback(okMsg, false, { icon: "bell", durationMs: 3600 });
  } else if (res.reason === "cooldown") {
    const cdMsg = `স্থানীয় ডাক বাজানো হয়েছে (পরের ফোন ডাক ${toBnDigits(res.retryAfterSec)} সেকেন্ড পরে)`;
    showFeedback(cdMsg, false, { icon: "bell", durationMs: 3600 });
  } else if (res.reason === "invalid_code") {
    updateCallStatusPill(false);
    const badMsg = "কোডটি সঠিক নয় — @sahay_call_bot থেকে নতুন কোড নিয়ে সংরক্ষণ করুন।";
    if (test) syncTelegramUI(badMsg, true);
    showFeedback(badMsg, true, { icon: "bell", durationMs: 4200 });
  } else {
    updateCallStatusPill(false);
    const failMsg = "ফোনে যায়নি, ইন্টারনেট দেখুন";
    if (test) syncTelegramUI(failMsg, true);
    showFeedback(failMsg, true, { icon: "bell", durationMs: 4200 });
  }
  return res;
}

dom.btnTelegramSave?.addEventListener("click", async () => {
  const raw = dom.inputTelegramCode?.value || "";
  const saved = saveTelegramCode(raw);
  if (!saved.ok) {
    syncTelegramUI("কোডের ধরন সঠিক নয়। উদাহরণ: 123456789-ABCD2345", true);
    showFeedback("সঠিক Telegram কোড লিখুন।", true);
    return;
  }
  telegramCode = saved.code;
  if (dom.inputTelegramCode) dom.inputTelegramCode.value = telegramCode;
  if (currentUser?.uid) {
    try {
      await pushUserTelegramCode(currentUser.uid, telegramCode);
      syncTelegramUI("কোড সংরক্ষিত ও আপনার Google অ্যাকাউন্টে সিঙ্ক হয়েছে — অন্য ডিভাইসেও পাওয়া যাবে।", false);
    } catch {
      syncTelegramUI("কোড এই ডিভাইসে সংরক্ষিত হয়েছে (ক্লাউড সিঙ্ক পরে হবে)।", false);
    }
  } else {
    syncTelegramUI("কোড সংরক্ষিত হয়েছে। Google-এ লগইন থাকলে অন্য ডিভাইসেও স্বয়ংক্রিয়ভাবে থাকবে।", false);
  }
  showFeedback("Telegram কোড সংরক্ষিত হয়েছে।", false, { icon: "check" });
  dom.btnTelegramSave.blur();
});

dom.btnTelegramTest?.addEventListener("click", async () => {
  dom.btnTelegramTest.disabled = true;
  try {
    await dispatchTelegramCall({ test: true });
  } finally {
    dom.btnTelegramTest.disabled = false;
    dom.btnTelegramTest.blur();
  }
});

dom.btnTelegramRemove?.addEventListener("click", async () => {
  clearTelegramCode();
  telegramCode = "";
  if (dom.inputTelegramCode) dom.inputTelegramCode.value = "";
  if (currentUser?.uid) {
    try {
      await clearUserTelegramCode(currentUser.uid);
      syncTelegramUI("সংযোগ এই ডিভাইস ও Google অ্যাকাউন্ট থেকে মুছে ফেলা হয়েছে।", false);
    } catch {
      syncTelegramUI("এই ডিভাইস থেকে মুছে গেছে (ক্লাউড থেকে মুছতে ইন্টারনেট দেখুন)।", true);
    }
  } else {
    syncTelegramUI("সংযোগ মুছে ফেলা হয়েছে। এই ডিভাইস থেকে আর ফোনে ডাক যাবে না।", false);
  }
  showFeedback("Telegram সংযোগ মুছে ফেলা হয়েছে।");
  dom.btnTelegramRemove.blur();
});

function renderPainLogUI() {
  if (!dom.painLogList) return;
  dom.painLogList.innerHTML = "";
  if (!painLog.length) {
    const empty = document.createElement("p");
    empty.className = "pain-log-empty";
    empty.textContent = "এখনো কোনো ব্যথার রেকর্ড নেই।";
    dom.painLogList.appendChild(empty);
    return;
  }
  const fmt = new Intl.DateTimeFormat("bn-BD", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  [...painLog].reverse().slice(0, 40).forEach((entry) => {
    const row = document.createElement("div");
    row.className = "pain-log-item";
    const label = document.createElement("strong");
    label.textContent =
      entry.part === "breathing"
        ? "শ্বাস নিতে কষ্ট (জরুরি)"
        : `${getPainPartLabel(entry.part)} — ${getPainLevelLabel(entry.level)}`;
    const when = document.createElement("span");
    when.className = "cg-subtle-meta";
    when.textContent = fmt.format(new Date(entry.ts));
    row.append(label, when);
    dom.painLogList.appendChild(row);
  });
}

dom.btnClearPainLog?.addEventListener("click", () => {
  painLog = clearPainLog();
  renderPainLogUI();
  showFeedback("ব্যথার তালিকা মুছে ফেলা হয়েছে।");
  dom.btnClearPainLog.blur();
});

dom.btnClearUsage?.addEventListener("click", () => {
  usageData = clearUsageData();
  sessionTopPhrases = [];
  if (currentTab === "phrases") rebuildPhraseBoard();
  refreshSuggestions({ immediateRow0: true, immediateGrid: currentTab === "write" });
  showFeedback("সময় অনুযায়ী ব্যবহারের হিসাব মুছে ফেলা হয়েছে।");
  dom.btnClearUsage.blur();
});

dom.btnClearMyData?.addEventListener("click", () => {
  dom.cgClearConfirm?.classList.remove("is-hidden");
});
dom.btnCgClearCancel?.addEventListener("click", () => {
  dom.cgClearConfirm?.classList.add("is-hidden");
});
dom.btnCgClearConfirm?.addEventListener("click", () => {
  dom.btnCgClearConfirm.disabled = true;
  handleClearMyData().finally(() => { dom.btnCgClearConfirm.disabled = false; });
});

// Mobile Notice
(function initMobileNotice() {
  const btnContinue = document.getElementById("btn-mobile-continue");
  const btnCopy = document.getElementById("btn-mobile-copy-link");
  try { if (sessionStorage.getItem("sahay_mobile_ok") === "1") document.body.classList.add("mobile-notice-dismissed"); } catch {}
  btnContinue?.addEventListener("click", () => { dismissMobileNotice(); btnContinue.blur(); });
  btnCopy?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(window.location.href); btnCopy.textContent = "কপি হয়েছে"; }
    catch { btnCopy.textContent = "কপি করা যায়নি"; }
    setTimeout(() => { btnCopy.textContent = "লিংক কপি করুন"; }, 2200);
  });
  window.addEventListener("resize", () => {
    if (!isMobileNoticeVisible() && !caregiverMode && !activeOverlay && getActiveScanner()?.paused) {
      getActiveScanner().resume();
    }
  });
})();

// Boot
async function initApp() {
  applyVisualSettings(settings);
  updateAccountUI();
  syncTelegramUI();
  renderPainLogUI();
  updateTtsStatus(tts.state);
  populateVoiceSelect(dom, tts, settings.voiceURI);
  renderEditor();
  const loadFailed = [];
  try {
    const [loadedLex, loadedPhr] = await Promise.all([
      loadLexicon().catch(() => { loadFailed.push("শব্দ পরামর্শ"); return { words: [], bigram: {} }; }),
      loadPhrases().catch(() => { loadFailed.push("ফ্রেজ"); return []; }),
    ]);
    lexicon = loadedLex;
    phraseCategories = loadedPhr;
  } catch {
    loadFailed.push("ডেটা");
  }
  currentSuggestions = suggestLocal(
    editor.getPrefix(),
    editor.getPrevWord(),
    lexicon.words,
    lexicon.bigram,
    14,
    personalModel,
    settings.timeAwareEnabled ? usageData : null
  );
  let guideSeen = false;
  try { guideSeen = localStorage.getItem("sahay_guide_seen_v1") === "1"; } catch {}
  const showGuide = !guideSeen && !isMobileNoticeVisible();
  const startScan = !isMobileNoticeVisible() && !showGuide;
  rebuildWriteKeyboard({ restart: startScan });
  if (!startScan) writeScanner.pause(showGuide ? "welcome_guide" : "mobile_notice");
  if (showGuide) openWelcomeGuide();
  if (loadFailed.length > 0) showFeedback(`${loadFailed.join(" ও ")} লোড হয়নি।`, true, { durationMs: 5000 });
  updateLogCount();

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  // Preload immediately (not delayed) so popup login opens synchronously inside the first click gesture
  preloadFirebase();
  const redirectState = await checkRedirectLoginResult().catch((err) => {
    const msg = formatFirebaseErrorBn(err);
    authRestoring = false;
    cachedAuthProfile = null;
    updateAccountUI(msg, true);
    showFeedback(msg, true, { durationMs: 4500 });
    return { pending: false, user: null, emptyAfterRedirect: false };
  });
  if (redirectState?.user) {
    syncAfterLogin(redirectState.user);
  } else if (redirectState?.emptyAfterRedirect) {
    authRestoring = false;
    cachedAuthProfile = null;
    clearCachedAuthProfile();
    const msg = "Redirect লগইন টিকেনি — ব্রাউজারের popup অনুমোদন করে আবার ‘Google দিয়ে লগইন’ চাপুন।";
    updateAccountUI(msg, true);
    showFeedback(msg, true, { durationMs: 5500 });
  }
  subscribeAuthIfHinted((u) => {
    authRestoring = false;
    if (u && (!currentUser || currentUser.uid !== u.uid)) syncAfterLogin(u);
    else if (!u) {
      currentUser = null;
      cachedAuthProfile = null;
      clearCachedAuthProfile();
      updateAccountUI();
    }
  }, { force: Boolean(redirectState?.pending) });
}

// Paint account state synchronously at module load so signed-in users never see "Google দিয়ে লগইন" flash
updateAccountUI();

initApp();
