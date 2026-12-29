/**
 * Bangla frequency-ordered keyboard layouts (Section 6.7 frozen inventory)
 * plus safe recovery/navigation rows.
 *
 * Every Bangla string is normalized to Unicode NFC.
 * Vowel signs keep display label ("কা", "কি"...) separate from output value ("\u09BE", "\u09BF"...).
 */

import { normalizeBangla, toBnDigits } from "./bangla.js";

const nfc = normalizeBangla;

function key(output, display = output, charType = "consonant") {
  return {
    kind: "char",
    output: nfc(output),
    display: nfc(display),
    charType,
  };
}

function cmd(command, display, extra = {}) {
  return {
    kind: "cmd",
    cmd: command,
    display,
    ...extra,
  };
}

/**
 * Exact Page 1 inventory from Section 6.7 (Rows 1–4, Cols 1–8) + Figure 3 Row 5 commands.
 */
export const PAGE_1_ROWS = [
  // Row 1
  [
    key("\u09BE", "কা", "sign"),
    key("র", "র", "consonant"),
    key("\u09C7", "কে", "sign"),
    key("ক", "ক", "consonant"),
    key("ন", "ন", "consonant"),
    key("\u09BF", "কি", "sign"),
    key("\u09CD", "ক্", "hasanta"),
    key("ত", "ত", "consonant"),
  ],
  // Row 2
  [
    key("ব", "ব", "consonant"),
    key("স", "স", "consonant"),
    key("ম", "ম", "consonant"),
    key("ল", "ল", "consonant"),
    key("দ", "দ", "consonant"),
    key("প", "প", "consonant"),
    key("\u09C1", "কু", "sign"),
    key("\u09CB", "কো", "sign"),
  ],
  // Row 3
  [
    key("\u09C0", "কী", "sign"),
    key("য", "য", "consonant"),
    key("হ", "হ", "consonant"),
    key("জ", "জ", "consonant"),
    key("শ", "শ", "consonant"),
    key("ট", "ট", "consonant"),
    key("চ", "চ", "consonant"),
    key("গ", "গ", "consonant"),
  ],
  // Row 4
  [
    key("অ", "অ", "vowel"),
    key("আ", "আ", "vowel"),
    key("ই", "ই", "vowel"),
    key("উ", "উ", "vowel"),
    key("এ", "এ", "vowel"),
    key("ও", "ও", "vowel"),
    key("\u0982", "ক\u0982", "post_mark"),
    key("\u0983", "ক\u0983", "post_mark"),
  ],
  // Row 5 (Commands - matches Figure 3)
  [
    cmd("space", "স্পেস", { role: "action", icon: "␣" }),
    cmd("backspace", "মুছুন", { role: "danger", icon: "⌫" }),
    key("।", "।", "punct"),
    key("?", "?", "punct"),
    cmd("page2", "আরও", { role: "page", icon: "➜" }),
    cmd("speak", "বলুন", { role: "speak", icon: "🔊" }),
    cmd("navigate", "ফ্রেজ", { target: "phrases", role: "nav", icon: "💬" }),
    cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
  ],
];

/**
 * Exact Page 2 ("আরও") inventory from Section 6.7 (Rows 1–4 + Row 5 cols 1–3 conjuncts, cols 4–8 commands).
 */
export const PAGE_2_ROWS = [
  // Row 1
  [
    key("খ", "খ", "consonant"),
    key("ঘ", "ঘ", "consonant"),
    key("ঙ", "ঙ", "consonant"),
    key("ছ", "ছ", "consonant"),
    key("ঝ", "ঝ", "consonant"),
    key("ঞ", "ঞ", "consonant"),
    key("ঠ", "ঠ", "consonant"),
    key("ড", "ড", "consonant"),
  ],
  // Row 2
  [
    key("ঢ", "ঢ", "consonant"),
    key("ণ", "ণ", "consonant"),
    key("থ", "থ", "consonant"),
    key("ধ", "ধ", "consonant"),
    key("ফ", "ফ", "consonant"),
    key("ভ", "ভ", "consonant"),
    key("ষ", "ষ", "consonant"),
    key("\u0981", "কঁ", "chandrabindu"),
  ],
  // Row 3
  [
    key("\u09C2", "কূ", "sign"),
    key("\u09C3", "কৃ", "sign"),
    key("\u09C8", "কৈ", "sign"),
    key("\u09CC", "কৌ", "sign"),
    key("ঈ", "ঈ", "vowel"),
    key("ঊ", "ঊ", "vowel"),
    key("ঐ", "ঐ", "vowel"),
    key("ঔ", "ঔ", "vowel"),
  ],
  // Row 4
  [
    key("ড়", "ড়", "consonant"),
    key("য়", "য়", "consonant"),
    key("ৎ", "ৎ", "consonant"),
    key("ক্ষ", "ক্ষ", "conjunct"),
    key("জ্ঞ", "জ্ঞ", "conjunct"),
    key("ন্দ", "ন্দ", "conjunct"),
    key("ন্ত", "ন্ত", "conjunct"),
    key("স্ত", "স্ত", "conjunct"),
  ],
  // Row 5 (Conjuncts in cols 1–3, commands in cols 4–8 per Section 6.2 & 6.7)
  [
    key("ঙ্গ", "ঙ্গ", "conjunct"),
    key("ত্র", "ত্র", "conjunct"),
    key("দ্ধ", "দ্ধ", "conjunct"),
    cmd("page1", "ফিরুন", { role: "page", icon: "↩" }),
    cmd("space", "স্পেস", { role: "action", icon: "␣" }),
    cmd("backspace", "মুছুন", { role: "danger", icon: "⌫" }),
    cmd("speak", "বলুন", { role: "speak", icon: "🔊" }),
    key("।", "।", "punct"),
  ],
];

/**
 * Row 6 on Write: error-recovery, formatting/export (Full) or bedside Quick Call (Simple).
 */
/**
 * Unified 10-item Write action row (Step 2.6).
 * "সব মুছুন" and "মেনু" live cleanly inside "আরও কাজ" (more_actions overlay) with confirmation.
 */
export function buildWriteActionRow(page = 1) {
  return [
    cmd("space", "ফাঁকা দিন", { role: "action" }),
    key("।", "।", "punct"),
    key("?", "?", "punct"),
    cmd("speak", "বলুন", { role: "speak" }),
    cmd("backspace", "মুছুন", { role: "action" }),
    cmd("undo", "বাতিল", { role: "undo" }),
    page === 2
      ? cmd("page1", "ফিরুন", { role: "page" })
      : cmd("page2", "আরও বর্ণ", { role: "page" }),
    cmd("navigate", "ফ্রেজ", { target: "phrases", role: "nav" }),
    cmd("pause", "বিরতি", { role: "nav" }),
    cmd("more_actions", "আরও কাজ", { role: "nav" }),
  ];
}

export function buildWriteRecoveryRow(page = 1, _boardMode = "full") {
  // Exported for backwards compatibility with callers/tests referencing the bottom action row
  return buildWriteActionRow(page);
}

/**
 * 2-page Smart Kar Row definitions so every sign, fola, hasanta & post-mark fits comfortably
 * without shrinking tiles (Step 2.3 & 2.4).
 */
const SMART_KAR_DEFS_P1 = [
  { out: "\u09BE", type: "sign" },
  { out: "\u09BF", type: "sign" },
  { out: "\u09C0", type: "sign" },
  { out: "\u09C1", type: "sign" },
  { out: "\u09C7", type: "sign" },
  { out: "\u09CB", type: "sign" },
  { out: "\u09CD\u09AF", type: "fola", hint: "য-ফলা" },
  { out: "\u09CD\u09B0", type: "fola", hint: "র-ফলা" },
  { out: "\u09CD", type: "hasanta", hint: "যুক্ত" },
];

const SMART_KAR_DEFS_P2 = [
  { out: "\u09CD\u09AC", type: "fola", hint: "ব-ফলা" },
  { out: "\u09C2", type: "sign" },
  { out: "\u09C3", type: "sign" },
  { out: "\u09C8", type: "sign" },
  { out: "\u09CC", type: "sign" },
  { out: "\u0982", type: "post_mark" },
  { out: "\u0983", type: "post_mark" },
  { out: "\u0981", type: "chandrabindu" },
];

export function buildSmartKarRow(signBase, karPage = 0) {
  if (!signBase) return [];
  const defs = karPage === 1 ? SMART_KAR_DEFS_P2 : SMART_KAR_DEFS_P1;
  const tiles = defs.map((d) => ({
    kind: "char",
    output: nfc(d.out),
    display: nfc(signBase + d.out),
    charType: d.type,
    hint: d.hint || "",
    isSmartKar: true,
  }));
  if (karPage === 1) {
    return [cmd("kar_prev", "← আগে", { role: "kar_more", isSmartKar: true }), ...tiles];
  }
  return [...tiles, cmd("kar_more", "আরও কার", { role: "kar_more", isSmartKar: true })];
}

export function buildPostMarkRow(signBase) {
  if (!signBase) return [];
  return [
    { kind: "char", output: nfc("\u0982"), display: nfc(signBase + "\u0982"), charType: "post_mark", isSmartKar: true },
    { kind: "char", output: nfc("\u0983"), display: nfc(signBase + "\u0983"), charType: "post_mark", isSmartKar: true },
    { kind: "char", output: nfc("\u0981"), display: nfc(signBase + "\u0981"), charType: "chandrabindu", isSmartKar: true },
  ];
}

export const WRITE_CMD_PAGE_1 = [
  cmd("space", "স্পেস", { role: "action", icon: "␣" }),
  key("।", "।", "punct"),
  cmd("speak", "বলুন", { role: "speak", icon: "volume" }),
  cmd("backspace", "মুছুন", { role: "danger_subtle", icon: "backspace" }),
  cmd("page2", "আরও বর্ণ", { role: "page", icon: "arrowRight" }),
  key("?", "?", "punct"),
  cmd("navigate", "ফ্রেজ", { target: "phrases", role: "nav", icon: "chat" }),
  cmd("menu", "মেনু", { role: "nav", icon: "menu" }),
];

export const WRITE_CMD_PAGE_2 = [
  cmd("page1", "ফিরুন", { role: "page", icon: "↩" }),
  cmd("space", "স্পেস", { role: "action", icon: "␣" }),
  cmd("speak", "বলুন", { role: "speak", icon: "🔊" }),
  cmd("backspace", "মুছুন", { role: "danger", icon: "⌫" }),
  key("।", "।", "punct"),
];

/**
 * Frequency order provenance for Smart Write Page 1 (`WRITE_FREQ_PAGE_1`):
 * 1. Base consonant rank derives from standard written Bangla frequency (Section 6.7),
 *    with kar-signs extracted into the contextual Smart Kar Row so 26 consonants fit on Page 1.
 * 2. Evaluated against raw corpus character counts in `tools/bn_corpus.txt` (where ম, ন lead due to
 *    "আমি/আমার/আমাকে/মা"): KLM simulation across the 20 coverage sentences confirms that with
 *    prediction ON, this residual prefix-first order (`ক র ব ম ন ত স ল`) is faster
 *    (876.0s vs 901.0s) because high-frequency ম-words resolve directly from Row 0 predictions.
 */
export const WRITE_FREQ_PAGE_1 = [
  [
    key("ক", "ক", "consonant"),
    key("র", "র", "consonant"),
    key("ব", "ব", "consonant"),
    key("ম", "ম", "consonant"),
    key("ন", "ন", "consonant"),
    key("ত", "ত", "consonant"),
    key("স", "স", "consonant"),
    key("ল", "ল", "consonant"),
  ],
  [
    key("দ", "দ", "consonant"),
    key("প", "প", "consonant"),
    key("খ", "খ", "consonant"),
    key("ছ", "ছ", "consonant"),
    key("ভ", "ভ", "consonant"),
    key("জ", "জ", "consonant"),
    key("গ", "গ", "consonant"),
    key("হ", "হ", "consonant"),
  ],
  [
    key("য", "য", "consonant"),
    key("য়", "য়", "consonant"),
    key("শ", "শ", "consonant"),
    key("চ", "চ", "consonant"),
    key("থ", "থ", "consonant"),
    key("ধ", "ধ", "consonant"),
    key("ট", "ট", "consonant"),
    key("ড", "ড", "consonant"),
  ],
  [
    key("অ", "অ", "vowel"),
    key("আ", "আ", "vowel"),
    key("ই", "ই", "vowel"),
    key("উ", "উ", "vowel"),
    key("এ", "এ", "vowel"),
    key("ও", "ও", "vowel"),
    key("ষ", "ষ", "consonant"),
    key("ফ", "ফ", "consonant"),
  ],
  WRITE_CMD_PAGE_1,
];

export const WRITE_FREQ_PAGE_2_BASE = [
  [
    key("ঘ", "ঘ", "consonant"),
    key("ঙ", "ঙ", "consonant"),
    key("ঝ", "ঝ", "consonant"),
    key("ঞ", "ঞ", "consonant"),
    key("ঠ", "ঠ", "consonant"),
    key("ঢ", "ঢ", "consonant"),
    key("ণ", "ণ", "consonant"),
    key("ৎ", "ৎ", "consonant"),
  ],
  [
    key("ড়", "ড়", "consonant"),
    key("ঈ", "ঈ", "vowel"),
    key("ঊ", "ঊ", "vowel"),
    key("ঐ", "ঐ", "vowel"),
    key("ঔ", "ঔ", "vowel"),
    key("ক্ষ", "ক্ষ", "conjunct"),
    key("জ্ঞ", "জ্ঞ", "conjunct"),
    key("ন্দ", "ন্দ", "conjunct"),
  ],
  [
    key("ন্ত", "ন্ত", "conjunct"),
    key("স্ত", "স্ত", "conjunct"),
    key("ঙ্গ", "ঙ্গ", "conjunct"),
    key("ত্র", "ত্র", "conjunct"),
    key("দ্ধ", "দ্ধ", "conjunct"),
  ],
  WRITE_CMD_PAGE_2,
];

export const WRITE_ALPHA_PAGE_1 = [
  [
    key("অ", "অ", "vowel"),
    key("আ", "আ", "vowel"),
    key("ই", "ই", "vowel"),
    key("ঈ", "ঈ", "vowel"),
    key("উ", "উ", "vowel"),
    key("ঊ", "ঊ", "vowel"),
    key("এ", "এ", "vowel"),
    key("ঐ", "ঐ", "vowel"),
  ],
  [
    key("ও", "ও", "vowel"),
    key("ঔ", "ঔ", "vowel"),
    key("ক", "ক", "consonant"),
    key("খ", "খ", "consonant"),
    key("গ", "গ", "consonant"),
    key("ঘ", "ঘ", "consonant"),
    key("ঙ", "ঙ", "consonant"),
    key("চ", "চ", "consonant"),
  ],
  [
    key("ছ", "ছ", "consonant"),
    key("জ", "জ", "consonant"),
    key("ঝ", "ঝ", "consonant"),
    key("ঞ", "ঞ", "consonant"),
    key("ট", "ট", "consonant"),
    key("ঠ", "ঠ", "consonant"),
    key("ড", "ড", "consonant"),
    key("ঢ", "ঢ", "consonant"),
  ],
  [
    key("ণ", "ণ", "consonant"),
    key("ত", "ত", "consonant"),
    key("থ", "থ", "consonant"),
    key("দ", "দ", "consonant"),
    key("ধ", "ধ", "consonant"),
    key("ন", "ন", "consonant"),
    key("প", "প", "consonant"),
    key("ফ", "ফ", "consonant"),
  ],
  WRITE_CMD_PAGE_1,
];

export const WRITE_ALPHA_PAGE_2_BASE = [
  [
    key("ব", "ব", "consonant"),
    key("ভ", "ভ", "consonant"),
    key("ম", "ম", "consonant"),
    key("য", "য", "consonant"),
    key("র", "র", "consonant"),
    key("ল", "ল", "consonant"),
    key("শ", "শ", "consonant"),
    key("ষ", "ষ", "consonant"),
  ],
  [
    key("স", "স", "consonant"),
    key("হ", "হ", "consonant"),
    key("ড়", "ড়", "consonant"),
    key("য়", "য়", "consonant"),
    key("ৎ", "ৎ", "consonant"),
    key("ক্ষ", "ক্ষ", "conjunct"),
    key("জ্ঞ", "জ্ঞ", "conjunct"),
    key("ন্দ", "ন্দ", "conjunct"),
  ],
  [
    key("ন্ত", "ন্ত", "conjunct"),
    key("স্ত", "স্ত", "conjunct"),
    key("ঙ্গ", "ঙ্গ", "conjunct"),
    key("ত্র", "ত্র", "conjunct"),
    key("দ্ধ", "দ্ধ", "conjunct"),
  ],
  WRITE_CMD_PAGE_2,
];

/**
 * Plain alphabetical layout (Condition A in Section 7 Evaluation Plan).
 * Uses the exact same 67 frozen inventory characters ordered alphabetically
 * (vowels, consonants, vowel signs, conjuncts) for fair KLM & user-study comparison.
 */
export const PAGE_1_ALPHA_ROWS = [
  // Row 1: Independent vowels (8)
  [
    key("অ", "অ", "vowel"),
    key("আ", "আ", "vowel"),
    key("ই", "ই", "vowel"),
    key("ঈ", "ঈ", "vowel"),
    key("উ", "উ", "vowel"),
    key("ঊ", "ঊ", "vowel"),
    key("এ", "এ", "vowel"),
    key("ঐ", "ঐ", "vowel"),
  ],
  // Row 2: ও ঔ + ক-বর্গ + চ (8)
  [
    key("ও", "ও", "vowel"),
    key("ঔ", "ঔ", "vowel"),
    key("ক", "ক", "consonant"),
    key("খ", "খ", "consonant"),
    key("গ", "গ", "consonant"),
    key("ঘ", "ঘ", "consonant"),
    key("ঙ", "ঙ", "consonant"),
    key("চ", "চ", "consonant"),
  ],
  // Row 3: ছ..ড (8)
  [
    key("ছ", "ছ", "consonant"),
    key("জ", "জ", "consonant"),
    key("ঝ", "ঝ", "consonant"),
    key("ঞ", "ঞ", "consonant"),
    key("ট", "ট", "consonant"),
    key("ঠ", "ঠ", "consonant"),
    key("ড", "ড", "consonant"),
    key("ঢ", "ঢ", "consonant"),
  ],
  // Row 4: ণ..ফ (8)
  [
    key("ণ", "ণ", "consonant"),
    key("ত", "ত", "consonant"),
    key("থ", "থ", "consonant"),
    key("দ", "দ", "consonant"),
    key("ধ", "ধ", "consonant"),
    key("ন", "ন", "consonant"),
    key("প", "প", "consonant"),
    key("ফ", "ফ", "consonant"),
  ],
  // Row 5: Commands (same 8 slots as frequency Page 1)
  PAGE_1_ROWS[4],
];

export const PAGE_2_ALPHA_ROWS = [
  // Row 1: ব..হ (8)
  [
    key("ব", "ব", "consonant"),
    key("ভ", "ভ", "consonant"),
    key("ম", "ম", "consonant"),
    key("য", "য", "consonant"),
    key("র", "র", "consonant"),
    key("ল", "ল", "consonant"),
    key("শ", "শ", "consonant"),
    key("ষ", "ষ", "consonant"),
  ],
  // Row 2: স হ ড় য় ৎ + া ি ী (8)
  [
    key("স", "স", "consonant"),
    key("হ", "হ", "consonant"),
    key("ড়", "ড়", "consonant"),
    key("য়", "য়", "consonant"),
    key("ৎ", "ৎ", "consonant"),
    key("\u09BE", "কা", "sign"),
    key("\u09BF", "কি", "sign"),
    key("\u09C0", "কী", "sign"),
  ],
  // Row 3: remaining signs & modifiers (8)
  [
    key("\u09C1", "কু", "sign"),
    key("\u09C2", "কূ", "sign"),
    key("\u09C3", "কৃ", "sign"),
    key("\u09C7", "কে", "sign"),
    key("\u09C8", "কৈ", "sign"),
    key("\u09CB", "কো", "sign"),
    key("\u09CC", "কৌ", "sign"),
    key("\u09CD", "ক্", "hasanta"),
  ],
  // Row 4: ং ঃ ঁ + 5 conjuncts (8)
  [
    key("\u0982", "ক\u0982", "post_mark"),
    key("\u0983", "ক\u0983", "post_mark"),
    key("\u0981", "কঁ", "chandrabindu"),
    key("ক্ষ", "ক্ষ", "conjunct"),
    key("জ্ঞ", "জ্ঞ", "conjunct"),
    key("ন্দ", "ন্দ", "conjunct"),
    key("ন্ত", "ন্ত", "conjunct"),
    key("স্ত", "স্ত", "conjunct"),
  ],
  // Row 5: Conjuncts + Back/Space/Delete/Speak/Danda
  PAGE_2_ROWS[4],
];

/**
 * Practice screen keyboard matrix aligned 1:1 with the Write keyboard (Step 5).
 * Always reserves Row 1 for Smart Kar (empty array [] skipped by Scanner — zero jump!).
 * Emergency ডাকুন sits at END of the bottom row; single non-red "নতুন করে".
 */
export function buildPracticeRows({
  page = 1,
  karPage = 0,
  suggestions = [],
  layoutMode = "frequency_prediction",
  signPreview = null,
} = {}) {
  const isAlpha = layoutMode === "plain_alpha";
  const useSug = layoutMode === "frequency_prediction";
  const suggestionRow = useSug
    ? (suggestions || []).slice(0, 5).map((word) => ({
        kind: "suggestion",
        word: nfc(word),
        display: nfc(word),
      }))
    : [];
  const pageRows = isAlpha
    ? (page === 2 ? WRITE_ALPHA_PAGE_2_BASE.slice(0, 3) : WRITE_ALPHA_PAGE_1.slice(0, 4))
    : (page === 2 ? WRITE_FREQ_PAGE_2_BASE.slice(0, 3) : WRITE_FREQ_PAGE_1.slice(0, 4));

  const canKar = Boolean(signPreview?.canAttachSign && signPreview?.signBase);
  const canPostMark = Boolean(!canKar && signPreview?.canAttachMark && signPreview?.signBase);
  const smartKarRow = canKar
    ? buildSmartKarRow(signPreview.signBase, karPage)
    : canPostMark
      ? buildPostMarkRow(signPreview.signBase)
      : [];

  const practiceActionRow = [
    cmd("space", "ফাঁকা দিন", { role: "action" }),
    key("।", "।", "punct"),
    key("?", "?", "punct"),
    cmd("backspace", "মুছুন", { role: "action" }),
    cmd("practice_undo", "বাতিল", { role: "undo" }),
    cmd("practice_reset", "নতুন করে", { role: "action" }),
    page === 2
      ? cmd("page1", "ফিরুন", { role: "page" })
      : cmd("page2", "আরও বর্ণ", { role: "page" }),
    cmd("practice_next_sentence", "পরের বাক্য", { role: "action" }),
    cmd("pause", "বিরতি", { role: "nav" }),
    cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
  ];

  return [suggestionRow, smartKarRow, ...pageRows, practiceActionRow];
}

/**
 * Scannable Formatting overlay rows (Bold, Italic, Underline, Apply to last word, Clear, Back).
 */
export function buildFormatMenuRows(activeStyle = { bold: false, italic: false, underline: false }) {
  return [
    [
      cmd("toggle_bold", `গাঢ় Bold (${activeStyle.bold ? "চালু" : "বন্ধ"})`, {
        role: "format",
        active: Boolean(activeStyle.bold),
        icon: "B",
      }),
      cmd("toggle_italic", `বাঁকা Italic (${activeStyle.italic ? "চালু" : "বন্ধ"})`, {
        role: "format",
        active: Boolean(activeStyle.italic),
        icon: "I",
      }),
      cmd("toggle_underline", `দাগ Underline (${activeStyle.underline ? "চালু" : "বন্ধ"})`, {
        role: "format",
        active: Boolean(activeStyle.underline),
        icon: "U",
      }),
    ],
    [
      cmd("apply_last_word", "শেষ শব্দে দিন", { role: "action", icon: "✨" }),
      cmd("clear_format", "ফরম্যাট সাধারণ করুন", { role: "undo", icon: "↺" }),
      cmd("close_overlay", "↩ লিখুন পাতায় ফিরুন", { role: "page" }),
    ],
  ];
}

/**
 * Scannable Adaptive Speed & Baseline overlay rows.
 */
export function buildAdaptiveMenuRows({ hasBaseline = false, enabled = false, calibrating = false } = {}) {
  return [
    [
      cmd(
        "start_baseline",
        calibrating ? "বেসলাইন চলছে…" : "বেসলাইন মাপুন (১০টি)",
        { role: "action", active: Boolean(calibrating), icon: "⏱" }
      ),
      cmd(
        "toggle_adaptive",
        enabled
          ? "স্বয়ংক্রিয় গতি: চালু"
          : hasBaseline
            ? "স্বয়ংক্রিয় গতি: বন্ধ"
            : "আগে বেসলাইন মাপুন",
        { role: "tool", active: Boolean(enabled), icon: "⚡" }
      ),
      cmd("reset_dwell", "গতি ১.০ সে. রিসেট", { role: "undo", icon: "↺" }),
      cmd("close_overlay", "↩ ফিরে যান", { role: "page" }),
    ],
  ];
}

/**
 * Feature 2: Big 1-row quick replies shown at Row 0 on BOTH Write & Phrases.
 * Keeps emergency ডাকুন at the end so "হ্যাঁ" takes exactly 2 switch presses.
 */
export const QUICK_REPLY_ROW = [
  cmd("quick_reply", "হ্যাঁ", { text: "হ্যাঁ", role: "quick_yes" }),
  cmd("quick_reply", "না", { text: "না", role: "quick_no" }),
  cmd("quick_reply", "পানি", { text: "আমি পানি খাবো", role: "quick_water" }),
  cmd("quick_pain", "ব্যথা", { text: "আমার ব্যথা করছে", role: "quick_pain" }),
  cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
];

/**
 * Legacy emergency phrase row kept exported for reference/tests.
 */
export const EMERGENCY_PHRASES_ROW = [
  cmd("speak_phrase", "শ্বাস নিতে কষ্ট হচ্ছে", { text: "শ্বাস নিতে কষ্ট হচ্ছে", role: "urgent" }),
  cmd("pain_menu", "ব্যথা করছে", { role: "urgent", icon: "heartPulse" }),
  cmd("speak_phrase", "ডাক্তার ডাকুন", { text: "ডাক্তার ডাকুন", role: "urgent" }),
  cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
];

/**
 * Feature 3 (Updated per sahay-pain-fix.md):
 * Row 0 puts breathing distress + quick call FIRST (2 presses for শ্বাস নিতে কষ্ট!).
 * Patient's RIGHT arm/leg sits on the LEFT side of the front-facing SVG body map.
 */
export function buildPainLocationRows() {
  return [
    [
      cmd("chest_breathing_alert", "শ্বাস নিতে কষ্ট", { role: "urgent_wide", icon: "bell" }),
      cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
    ],
    [
      cmd("select_pain_part", "মাথা", { part: "head", role: "phrase" }),
      cmd("select_pain_part", "গলা", { part: "neck", role: "phrase" }),
    ],
    [
      cmd("select_pain_part", "বুক", { part: "chest", role: "phrase" }),
      cmd("select_pain_part", "পেট", { part: "stomach", role: "phrase" }),
      cmd("select_pain_part", "পিঠ", { part: "back", role: "phrase" }),
      cmd("select_pain_part", "কোমর", { part: "waist", role: "phrase" }),
    ],
    [
      cmd("select_pain_part", "ডান হাত", { part: "right_arm", role: "phrase" }),
      cmd("select_pain_part", "বাম হাত", { part: "left_arm", role: "phrase" }),
    ],
    [
      cmd("select_pain_part", "ডান পা", { part: "right_leg", role: "phrase" }),
      cmd("select_pain_part", "বাম পা", { part: "left_leg", role: "phrase" }),
    ],
    [
      cmd("close_overlay", "ফিরুন", { role: "page", icon: "arrowLeft" }),
    ],
  ];
}

/**
 * Pain intensity picker (Step 2/2): 3 large color-coded cards with faces & 1-2-3 bars.
 */
export function buildPainLevelRows(partId) {
  return [
    [
      cmd("select_pain_level", "অল্প", { part: partId, level: "mild", role: "pain_mild", face: "mild", bars: 1 }),
      cmd("select_pain_level", "মাঝারি", { part: partId, level: "moderate", role: "pain_moderate", face: "moderate", bars: 2 }),
      cmd("select_pain_level", "খুব বেশি", { part: partId, level: "severe", role: "pain_severe", face: "severe", bars: 3 }),
    ],
    [
      cmd("pain_back_to_part", "অন্য জায়গা", { role: "page", icon: "arrowLeft" }),
      cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
    ],
  ];
}

/**
 * Pain cancel countdown row (Step 3 — 4s grace window for অল্প & মাঝারি).
 */
export function buildPainCancelRows() {
  return [
    [
      cmd("cancel_pain_send", "ভুল হয়েছে, বাতিল করতে সুইচ চাপুন", { role: "cancel_countdown" }),
    ],
  ];
}

/**
 * Phrase Board scan rows (Step 4):
 * Row 0 = Always-visible Emergency Row (incl. শ্বাস নিতে কষ্ট হচ্ছে, ব্যথা করছে, ডাক্তার ডাকুন, ডাকুন)
 * Row 1 = Categories
 * Rows 2..k = 2-column expanding phrase tiles
 * Final row = Write / Menu / Pause / ডাকুন
 */
export function buildPhraseBoardRows(categories = [], activeCategoryId = "needs", topPhrases = []) {
  const catRow = categories.map((cat) => ({
    kind: "cmd",
    cmd: "phrase_category",
    categoryId: cat.id,
    display: cat.label,
    role: cat.id === activeCategoryId ? "selected_cat" : "cat",
  }));

  const activeCat = categories.find((c) => c.id === activeCategoryId) || categories[0];
  const phrases = activeCat ? activeCat.phrases : [];
  const phraseRows = [];
  for (let i = 0; i < phrases.length; i += 2) {
    const pair = phrases.slice(i, i + 2).map((p) => ({
      kind: "cmd",
      cmd: "speak_phrase",
      phraseId: p.id,
      text: p.text,
      audio: p.audio || "",
      display: p.text,
      role: "phrase",
    }));
    phraseRows.push(pair);
  }

  const navRow = [
    cmd("navigate", "লিখতে ফিরে যাই", { target: "write", role: "primary", icon: "edit" }),
    cmd("menu", "মেনু", { role: "nav", icon: "menu" }),
    cmd("pause", "বিরতি", { role: "nav", icon: "pause" }),
    cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
  ];

  // Feature 4: Optional "এখন বেশি বলেন" row (max 4 phrases, only when >=3 uses); rest stays fixed!
  const frequentRow =
    Array.isArray(topPhrases) && topPhrases.length > 0
      ? topPhrases.slice(0, 4).map((p) => ({
          kind: "cmd",
          cmd: "speak_phrase",
          phraseId: p.id,
          text: p.text,
          audio: p.audio || "",
          display: p.text,
          role: "time_top",
        }))
      : null;

  return frequentRow
    ? [QUICK_REPLY_ROW, frequentRow, catRow, ...phraseRows, navRow]
    : [QUICK_REPLY_ROW, catRow, ...phraseRows, navRow];
}

/**
 * Settings page scan rows (Step 3 — 4 full-width single-color rows + bottom nav w/ ডাকুন).
 */
export const SETTINGS_ROW_GROUPS = [
  "আলোর গতি",
  "অক্ষরের আকার",
  "শব্দ",
  "দেখতে আরাম",
  "নেভিগেশন",
];

/**
 * Patient-facing safe switch-settings rows matching sahay-redesign.html.
 * Layout, speed limits, AI opt-in, and login stay strictly inside Caregiver Settings.
 */
export function buildPatientSettingsRows({ settings }) {
  const themeNames = {
    day: "দিন",
    cream: "ক্রিম",
    dark: "রাত",
    contrast: "কনট্রাস্ট",
  };
  const hlNames = {
    amber: "হলুদ",
    cyan: "নীল",
    coral: "কমলা",
  };
  const minD = Number(settings.patientMinDwell) || 800;
  const maxD = Number(settings.patientMaxDwell) || 2500;
  return [
    // Row 0: আলোর গতি
    [
      cmd("dwell_slower", "ধীরে", { role: "tool", isLimit: settings.dwellMs >= maxD }),
      cmd("dwell_faster", "তাড়াতাড়ি", { role: "tool", isLimit: settings.dwellMs <= minD }),
    ],
    // Row 1: অক্ষরের আকার (updates BOTH keyboard & editor font sizes together!)
    [
      cmd("kbd_size_down", "ছোট", { role: "tool", isLimit: settings.kbdFontSize <= 18 }),
      cmd("kbd_size_up", "বড়", { role: "tool", isLimit: settings.kbdFontSize >= 44 }),
    ],
    // Row 2: শব্দ (pill toggle switches)
    [
      cmd("toggle_sound_feedback", "বিপ শব্দ", {
        role: "tool",
        isToggle: true,
        active: Boolean(settings.soundFeedback),
        subLabel: settings.soundFeedback ? "চালু" : "বন্ধ",
      }),
      cmd("toggle_auto_speak", "পড়ে শোনাবে", {
        role: "tool",
        isToggle: true,
        active: Boolean(settings.autoSpeakWord),
        subLabel: settings.autoSpeakWord ? "চালু" : "বন্ধ",
      }),
      cmd("test_voice", "পরীক্ষা করুন", { role: "tool" }),
    ],
    // Row 3: দেখতে আরাম
    [
      cmd("cycle_app_theme", "পর্দা", {
        role: "tool",
        subLabel: themeNames[settings.appTheme] || "দিন",
      }),
      cmd("cycle_hl_theme", "আলোর রং", {
        role: "tool",
        colorDot:
          settings.highlightTheme === "cyan"
            ? "#59d6f0"
            : settings.highlightTheme === "coral"
              ? "#ff9e80"
              : "#ffc83d",
        subLabel: hlNames[settings.highlightTheme] || "হলুদ",
      }),
    ],
    // Row 4: Bottom Navigation bar (includes ডাকুন!)
    [
      cmd("navigate", "লিখতে ফিরে যাই", { target: "write", role: "primary", icon: "edit" }),
      cmd("menu", "মেনু", { role: "nav" }),
      cmd("pause", "বিরতি", { role: "nav" }),
      cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
    ],
  ];
}

export const SETTINGS_PRESETS = {
  comfort: {
    id: "comfort",
    label: "আরামদায়ক",
    desc: "দিনের আলো, সহজ বেডসাইড বোর্ড ও শান্ত গতি (১২০০ ms)",
    patch: {
      appTheme: "day",
      boardMode: "simple",
      writeLayout: "frequency",
      kbdFontSize: 30,
      editorFontSize: 30,
      dwellMs: 1200,
      patientMinDwell: 800,
      patientMaxDwell: 2500,
      highlightTheme: "amber",
      highlightSize: "thick",
    },
  },
  low_vision: {
    id: "low_vision",
    label: "কম দৃষ্টি",
    desc: "উচ্চ কনট্রাস্ট, বড় অক্ষর (৩৮px) ও অতিরিক্ত পুরু হাইলাইট",
    patch: {
      appTheme: "contrast",
      boardMode: "simple",
      writeLayout: "frequency",
      kbdFontSize: 38,
      editorFontSize: 38,
      dwellMs: 1400,
      patientMinDwell: 1000,
      patientMaxDwell: 2800,
      highlightTheme: "amber",
      highlightSize: "extra",
    },
  },
  fast: {
    id: "fast",
    label: "দ্রুত ব্যবহারকারী",
    desc: "সম্পূর্ণ বোর্ড, দ্রুত গতি (৮০০ ms) ও সুস্পষ্ট অক্ষর",
    patch: {
      appTheme: "day",
      boardMode: "full",
      writeLayout: "frequency",
      kbdFontSize: 26,
      editorFontSize: 26,
      dwellMs: 800,
      patientMinDwell: 500,
      patientMaxDwell: 2000,
      highlightTheme: "cyan",
      highlightSize: "thick",
    },
  },
};

export function buildSettingsRows(ctx) {
  // Keep legacy export name pointing cleanly to the safe patient switch rows
  return buildPatientSettingsRows(ctx);
}

/**
 * Help screen global navigation scan row.
 */
export function buildHelpRows() {
  return [
    [
      cmd("navigate", "লিখতে ফিরে যাই", { target: "write", role: "primary", icon: "edit" }),
      cmd("menu", "মেনু", { role: "nav" }),
      cmd("pause", "বিরতি", { role: "nav" }),
      cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
    ],
  ];
}

const QUICK_REPLY_EXCLUDED_WORDS = new Set(
  QUICK_REPLY_ROW.filter((k) => k.cmd === "quick_reply" || k.cmd === "quick_pain").map((k) =>
    nfc(k.display)
  )
);

/**
 * Build the complete scan matrix for the Write keyboard (Feature 2 + sahay-pain-fix গ.2):
 * Row 0 = Quick Replies (হ্যাঁ | না | পানি | ব্যথা | ডাকুন) — 2 presses for "হ্যাঁ"!
 * Row 1 = Suggestions (excluding Row 0 quick-reply words to avoid duplicates) + (আরও / আগের ৫)
 * Row 2 = Reserved Smart Kar Row (empty [] when no consonant is active — zero jump!)
 * Rows 3..6 = 4 letter rows (Page 1) or 3 letter/conjunct rows (Page 2)
 * Final row = Unified 10-item Action Row
 */
export function buildWriteRows({
  page = 1,
  karPage = 0,
  suggestions = [],
  suggestionPage = 0,
  writeLayout = "frequency",
  signPreview = null,
  boardMode = "full",
} = {}) {
  const allSugs = (suggestions || [])
    .map((w) => nfc(w))
    .filter((w) => w && !QUICK_REPLY_EXCLUDED_WORDS.has(w))
    .slice(0, 10);
  const useMorePage = allSugs.length > 5 && suggestionPage === 1;
  const pageWords = useMorePage ? allSugs.slice(5, 10) : allSugs.slice(0, 5);
  const suggestionRow = pageWords.map((word) => ({
    kind: "suggestion",
    word: nfc(word),
    display: nfc(word),
  }));
  if (allSugs.length > 5) {
    suggestionRow.push(
      useMorePage
        ? cmd("more_words", "আগের ৫", { role: "page" })
        : cmd("more_words", "আরও", { role: "page" })
    );
  }

  const isAlpha = writeLayout === "alphabetical";
  const charRows = isAlpha
    ? (page === 2 ? WRITE_ALPHA_PAGE_2_BASE.slice(0, 3) : WRITE_ALPHA_PAGE_1.slice(0, 4))
    : (page === 2 ? WRITE_FREQ_PAGE_2_BASE.slice(0, 3) : WRITE_FREQ_PAGE_1.slice(0, 4));

  const canKar = Boolean(signPreview?.canAttachSign && signPreview?.signBase);
  const canPostMark = Boolean(!canKar && signPreview?.canAttachMark && signPreview?.signBase);
  const smartKarRow = canKar
    ? buildSmartKarRow(signPreview.signBase, karPage)
    : canPostMark
      ? buildPostMarkRow(signPreview.signBase)
      : [];

  const actionRow = buildWriteActionRow(page, boardMode);
  return [QUICK_REPLY_ROW, suggestionRow, smartKarRow, ...charRows, actionRow];
}

/**
 * "আরও কাজ" (More Actions) overlay opened from Write's action row (Step 2.6).
 */
export function buildMoreActionsRows() {
  return [
    [
      cmd("clear_prompt", "সব মুছুন", { role: "danger", icon: "trash" }),
      cmd("menu", "মেনু", { role: "nav", icon: "menu" }),
      cmd("export_pdf", "সেভ: PDF", { role: "export", icon: "fileText" }),
      cmd("export_docx", "সেভ: Word", { role: "export", icon: "fileText" }),
    ],
    [
      cmd("format_menu", "ফরম্যাট", { role: "format", icon: "edit" }),
      cmd("adaptive_menu", "গতি", { role: "nav", icon: "zap" }),
      cmd("close_overlay", "ফিরে যান", { role: "page", icon: "arrowLeft" }),
      cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
    ],
  ];
}

/**
 * Global Menu overlay scan rows — contextual by current view!
 * Outside Write, PDF/Word/Format are omitted so the menu stays calm, spacious, and unclipped.
 */
export function buildMenuRows(currentView = "write") {
  const navRow = [
    cmd("navigate", "লিখুন", { target: "write", role: "nav", icon: "edit" }),
    cmd("navigate", "ফ্রেজ", { target: "phrases", role: "nav", icon: "chat" }),
    cmd("navigate", "অনুশীলন", { target: "practice", role: "nav", icon: "target" }),
    cmd("navigate", "সেটিংস", { target: "settings", role: "nav", icon: "sliders" }),
    cmd("navigate", "সাহায্য", { target: "help", role: "nav", icon: "help" }),
  ];
  const controlRow = [
    cmd("adaptive_menu", "গতি", { role: "nav", icon: "zap" }),
    cmd("close_menu", "ফিরুন", { role: "page", icon: "arrowLeft" }),
    cmd("pause", "বিরতি", { role: "nav", icon: "pause" }),
    cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
  ];
  if (currentView !== "write") {
    return [navRow, controlRow];
  }
  return [
    navRow,
    [
      cmd("export_pdf", "PDF", { role: "export", icon: "fileText" }),
      cmd("export_docx", "Word", { role: "export", icon: "fileText" }),
      cmd("format_menu", "ফরম্যাট", { role: "format", icon: "edit" }),
      cmd("adaptive_menu", "গতি", { role: "nav", icon: "zap" }),
    ],
    [
      cmd("close_menu", "ফিরুন", { role: "page", icon: "arrowLeft" }),
      cmd("pause", "বিরতি", { role: "nav", icon: "pause" }),
      cmd("quick_call", "ডাকুন", { role: "emergency", icon: "bell" }),
    ],
  ];
}

/**
 * Confirmation modal scan rows for destructive "Clear All" action.
 * Safe Cancel option is ALWAYS first so accidental presses cancel safely.
 */
export function buildClearConfirmRows() {
  return [
    [
      cmd("cancel_clear", "না, ফিরে যান", { role: "page", icon: "↩" }),
      cmd("confirm_clear", "হ্যাঁ, সব মুছুন", { role: "danger", icon: "🗑" }),
    ],
  ];
}

/**
 * Inventory verification helper: returns every character in Page 1 and Page 2.
 */
export function getInventoryEntries() {
  const out = [];
  const collect = (rows, pageNum) => {
    rows.slice(0, 5).forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        if (cell.kind === "char") {
          out.push({
            output: cell.output,
            display: cell.display,
            charType: cell.charType,
            page: pageNum,
            row: rIdx + 1,
            col: cIdx + 1,
          });
        }
      });
    });
  };
  collect(PAGE_1_ROWS, 1);
  collect(PAGE_2_ROWS, 2);
  return out;
}
