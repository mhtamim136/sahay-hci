/**
 * Local settings persistence wrapper (localStorage with safe fallback).
 * Works cleanly in both browser and Node test environments.
 */

export const STORAGE_KEY = "sahay_settings_v1";
export const GEMINI_CONSENT_VERSION = 1;

export const FONT_OPTIONS = [
  { id: "Noto Sans Bengali", label: "Noto Sans Bengali", desc: "পরিষ্কার ও সহজপাঠ্য (Default)" },
  { id: "Hind Siliguri", label: "Hind Siliguri", desc: "গোলাকার ও মসৃণ" },
  { id: "Baloo Da 2", label: "Baloo Da 2", desc: "বড় ও বন্ধুত্বপূর্ণ অক্ষর" },
  { id: "Noto Serif Bengali", label: "Noto Serif Bengali", desc: "বইয়ের মতো সেরিফ ধাঁচ" },
];

export const HIGHLIGHT_THEMES = {
  amber: {
    id: "amber",
    label: "সোনালি হলুদ (Amber Gold)",
    rowBorder: "#FACC15",
    rowGlow: "rgba(250, 204, 21, 0.24)",
    cellBg: "#F59E0B",
    cellFg: "#0F172A",
    cellRing: "#FEF08A",
  },
  cyan: {
    id: "cyan",
    label: "উজ্জ্বল নীল (High-Contrast Cyan)",
    rowBorder: "#22D3EE",
    rowGlow: "rgba(34, 211, 238, 0.24)",
    cellBg: "#06B6D4",
    cellFg: "#082F49",
    cellRing: "#A5F3FC",
  },
  coral: {
    id: "coral",
    label: "গোলাপি-কমলা (Warm Coral)",
    rowBorder: "#FB7185",
    rowGlow: "rgba(251, 113, 133, 0.25)",
    cellBg: "#F43F5E",
    cellFg: "#FFFFFF",
    cellRing: "#FECDD3",
  },
};

export const APP_THEMES = {
  dark: { id: "dark", label: "ডার্ক স্লেট (Dark Slate)" },
  day: { id: "day", label: "দিনের আলো (Warm Day Mode)" },
  cream: { id: "cream", label: "চোখ-সহনীয় ক্রিম (Soft Cream)" },
  contrast: { id: "contrast", label: "উচ্চ কনট্রাস্ট (High Contrast)" },
};

export const DEFAULT_SETTINGS = {
  dwellMs: 1000,
  adaptiveEnabled: false,      // Always OFF by default until fixed-speed baseline measured
  baselineSelMs: null,
  baseline: null,              // { baseSelMs, baseRatio, baseDwellMs, errors, sampleCount }
  sessionLabel: "hand",        // "hand" | "foot" (label only; hardware ORs both to SPACE)
  appTheme: "day",             // Warm Day Mode default for bedside eye comfort
  writeLayout: "frequency",    // "frequency" | "alphabetical"
  boardMode: "full",           // "full" | "simple" (bedside clutter-free mode)
  soundFeedback: false,        // Optional gentle Web Audio click on switch press
  autoSpeakWord: false,        // Optional: automatically speak completed words in Write mode
  timeAwareEnabled: true,      // Feature 4: local time-of-day ordering for starters & phrases
  painCancelSec: 4,            // Seconds to cancel mild/moderate pain alert before sending (0..10)
  geminiEnabled: false,        // Strict privacy opt-in: sends last 3 Bangla words online when enabled
  geminiConsentV: GEMINI_CONSENT_VERSION, // One-time migration flag so legacy true resets once only
  patientMinDwell: 800,        // Safe lower bound for patient switch speed controls
  patientMaxDwell: 2500,       // Safe upper bound for patient switch speed controls
  kbdFont: "Noto Sans Bengali",
  kbdFontSize: 40,
  editorFont: "Noto Sans Bengali",
  editorFontSize: 36,
  highlightTheme: "amber",
  highlightSize: "thick",      // "normal" | "thick" | "extra"
  voiceURI: "",
};

function getSafeStorage() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Blocked storage in sandboxed environment
  }
  return null;
}

export function loadSettings() {
  const store = getSafeStorage();
  if (!store) return { ...DEFAULT_SETTINGS };
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const hasConsent = parsed && Number(parsed.geminiConsentV) === GEMINI_CONSENT_VERSION;
    const clean = sanitizeSettings({
      ...DEFAULT_SETTINGS,
      ...parsed,
      geminiConsentV: hasConsent ? GEMINI_CONSENT_VERSION : 0,
    });
    if (!hasConsent) {
      store.setItem(STORAGE_KEY, JSON.stringify(clean));
    }
    return clean;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  const clean = sanitizeSettings(settings);
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return clean;
}

export function sanitizeSettings(raw) {
  const validFont = (name) =>
    FONT_OPTIONS.some((f) => f.id === name) ? name : DEFAULT_SETTINGS.kbdFont;
  const clamp = (n, min, max, fallback) => {
    const num = Number(n);
    return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
  };
  const baseSel =
    raw.baseline?.baseSelMs != null && Number.isFinite(Number(raw.baseline.baseSelMs))
      ? Math.max(200, Number(raw.baseline.baseSelMs))
      : raw.baselineSelMs != null && Number.isFinite(Number(raw.baselineSelMs))
        ? Math.max(200, Number(raw.baselineSelMs))
        : null;
  const baseline =
    baseSel != null
      ? {
          baseSelMs: baseSel,
          baseRatio:
            Number.isFinite(Number(raw.baseline?.baseRatio)) && raw.baseline.baseRatio > 0
              ? Number(raw.baseline.baseRatio)
              : null,
          baseDwellMs:
            Number.isFinite(Number(raw.baseline?.baseDwellMs)) && raw.baseline.baseDwellMs >= 500
              ? Number(raw.baseline.baseDwellMs)
              : 1000,
          errors: Number(raw.baseline?.errors) || 0,
          sampleCount: Number(raw.baseline?.sampleCount) || 10,
        }
      : null;

  const hasCurrentConsent = Number(raw.geminiConsentV) === GEMINI_CONSENT_VERSION;
  return {
    dwellMs: clamp(raw.dwellMs, 500, 3000, DEFAULT_SETTINGS.dwellMs),
    adaptiveEnabled: Boolean(raw.adaptiveEnabled && baseSel != null),
    baselineSelMs: baseSel,
    baseline,
    sessionLabel: raw.sessionLabel === "foot" ? "foot" : "hand",
    appTheme: APP_THEMES[raw.appTheme] ? raw.appTheme : DEFAULT_SETTINGS.appTheme,
    writeLayout: raw.writeLayout === "alphabetical" ? "alphabetical" : "frequency",
    boardMode: raw.boardMode === "simple" ? "simple" : "full",
    soundFeedback: Boolean(raw.soundFeedback),
    autoSpeakWord: Boolean(raw.autoSpeakWord),
    timeAwareEnabled: raw.timeAwareEnabled === undefined ? true : Boolean(raw.timeAwareEnabled),
    painCancelSec: clamp(raw.painCancelSec, 0, 10, DEFAULT_SETTINGS.painCancelSec),
    // One-time privacy migration: legacy saved geminiEnabled:true (missing geminiConsentV) resets to false
    geminiEnabled: hasCurrentConsent ? Boolean(raw.geminiEnabled) : false,
    geminiConsentV: GEMINI_CONSENT_VERSION,
    patientMinDwell: clamp(raw.patientMinDwell, 500, 2000, DEFAULT_SETTINGS.patientMinDwell),
    patientMaxDwell: clamp(
      raw.patientMaxDwell,
      Math.max(clamp(raw.patientMinDwell, 500, 2000, DEFAULT_SETTINGS.patientMinDwell) + 200, 700),
      3000,
      DEFAULT_SETTINGS.patientMaxDwell
    ),
    kbdFont: validFont(raw.kbdFont),
    kbdFontSize: clamp(raw.kbdFontSize, 18, 44, DEFAULT_SETTINGS.kbdFontSize),
    editorFont: validFont(raw.editorFont),
    editorFontSize: clamp(raw.editorFontSize, 18, 48, DEFAULT_SETTINGS.editorFontSize),
    highlightTheme: HIGHLIGHT_THEMES[raw.highlightTheme] ? raw.highlightTheme : "amber",
    highlightSize: ["normal", "thick", "extra"].includes(raw.highlightSize)
      ? raw.highlightSize
      : "thick",
    voiceURI: typeof raw.voiceURI === "string" ? raw.voiceURI : "",
  };
}

export function cycleOption(current, list) {
  const idx = list.indexOf(current);
  return list[(idx + 1) % list.length];
}

/**
 * Monotonic patient speed step helper (fixes inversion when current dwell is outside bounds).
 * - "faster" NEVER increases dwellMs; if already <= minBound, stays at currentMs.
 * - "slower" NEVER decreases dwellMs; if already >= maxBound, stays at currentMs.
 */
export function computePatientStepDwell(currentMs, direction, minBound = 800, maxBound = 2500, step = 200) {
  const cur = Number(currentMs) || 1000;
  const lo = Math.min(Number(minBound) || 800, Number(maxBound) || 2500);
  const hi = Math.max(Number(minBound) || 800, Number(maxBound) || 2500);
  if (direction === "faster") {
    if (cur <= lo) return cur;
    return Math.max(lo, cur - step);
  }
  if (cur >= hi) return cur;
  return Math.min(hi, cur + step);
}

