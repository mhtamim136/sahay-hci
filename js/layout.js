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
export function buildWriteRecoveryRow(page = 1, boardMode = "full") {
  if (boardMode === "simple") {
    if (page === 2) {
      return [
        cmd("undo", "বাতিল", { role: "undo", icon: "↶" }),
        cmd("quick_call", "ডাকুন", { role: "speak", icon: "🔔" }),
        cmd("clear_prompt", "সব মুছুন", { role: "danger", icon: "🗑" }),
        cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
        cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
      ];
    }
    return [
      cmd("undo", "বাতিল", { role: "undo", icon: "↶" }),
      cmd("quick_call", "ডাকুন", { role: "speak", icon: "🔔" }),
      cmd("clear_prompt", "সব মুছুন", { role: "danger", icon: "🗑" }),
      cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
    ];
  }
  if (page === 2) {
    return [
      cmd("undo", "বাতিল", { role: "undo", icon: "↶" }),
      cmd("quick_call", "ডাকুন", { role: "speak", icon: "🔔" }),
      cmd("format_menu", "ফরম্যাট", { role: "format", icon: "✎" }),
      cmd("clear_prompt", "সব মুছুন", { role: "danger", icon: "🗑" }),
      cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
      cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
    ];
  }
  return [
    cmd("undo", "বাতিল", { role: "undo", icon: "↶" }),
    cmd("quick_call", "ডাকুন", { role: "speak", icon: "🔔" }),
    cmd("format_menu", "ফরম্যাট", { role: "format", icon: "✎" }),
    cmd("export_pdf", "PDF", { role: "export", icon: "📄" }),
    cmd("export_docx", "Word", { role: "export", icon: "📝" }),
    cmd("adaptive_menu", "গতি", { role: "nav", icon: "⚡" }),
    cmd("clear_prompt", "সব মুছুন", { role: "danger", icon: "🗑" }),
    cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
  ];
}

const SMART_KAR_DEFS_P1 = [
  { out: "\u09BE", type: "sign" },
  { out: "\u09BF", type: "sign" },
  { out: "\u09C0", type: "sign" },
  { out: "\u09C1", type: "sign" },
  { out: "\u09C7", type: "sign" },
  { out: "\u09CB", type: "sign" },
  { out: "\u09CD\u09AF", type: "fola", hint: "য-ফলা" },
  { out: "\u09CD\u09B0", type: "fola", hint: "র-ফলা" },
  { out: "\u09CD\u09AC", type: "fola", hint: "ব-ফলা" },
  { out: "\u09CD", type: "hasanta", hint: "যুক্ত" },
  { out: "\u0982", type: "post_mark" },
];

const SMART_KAR_DEFS_P2 = [
  { out: "\u09C2", type: "sign" },
  { out: "\u09C3", type: "sign" },
  { out: "\u09C8", type: "sign" },
  { out: "\u09CC", type: "sign" },
  { out: "\u09CD\u09AF", type: "fola", hint: "য-ফলা" },
  { out: "\u09CD\u09B0", type: "fola", hint: "র-ফলা" },
  { out: "\u09CD\u09AC", type: "fola", hint: "ব-ফলা" },
  { out: "\u09CD", type: "hasanta", hint: "যুক্ত" },
  { out: "\u0983", type: "post_mark" },
  { out: "\u0981", type: "chandrabindu" },
];

export function buildSmartKarRow(signBase, page = 1) {
  if (!signBase) return [];
  const defs = page === 2 ? SMART_KAR_DEFS_P2 : SMART_KAR_DEFS_P1;
  return defs.map((d) => ({
    kind: "char",
    output: nfc(d.out),
    display: nfc(signBase + d.out),
    charType: d.type,
    hint: d.hint || "",
    isSmartKar: true,
  }));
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
  cmd("speak", "বলুন", { role: "speak", icon: "🔊" }),
  cmd("backspace", "মুছুন", { role: "danger", icon: "⌫" }),
  cmd("page2", "আরও", { role: "page", icon: "➜" }),
  key("?", "?", "punct"),
  cmd("navigate", "ফ্রেজ", { target: "phrases", role: "nav", icon: "💬" }),
  cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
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
 * Practice screen keyboard matrix supporting A (plain_alpha), B (frequency_only),
 * and C (frequency_prediction) — aligned 1:1 with the Smart Write layout & Smart Kar Row
 * so patient muscle memory transfers seamlessly between Write and Practice.
 */
export function buildPracticeRows({
  page = 1,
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
    ? (page === 2 ? WRITE_ALPHA_PAGE_2_BASE : WRITE_ALPHA_PAGE_1)
    : (page === 2 ? WRITE_FREQ_PAGE_2_BASE : WRITE_FREQ_PAGE_1);

  const canKar = Boolean(signPreview?.canAttachSign && signPreview?.signBase);
  const canPostMark = Boolean(!canKar && signPreview?.canAttachMark && signPreview?.signBase);
  const smartKarRows = canKar ? [buildSmartKarRow(signPreview.signBase, page)] : [];

  let bodyRows = pageRows;
  if (page === 2 && canPostMark) {
    const markItems = buildPostMarkRow(signPreview.signBase);
    bodyRows = [pageRows[0], pageRows[1], [...pageRows[2], ...markItems], pageRows[3]];
  }

  const practiceRow6 = [
    cmd("practice_undo", "বাতিল", { role: "undo", icon: "↶" }),
    cmd("practice_reset", "নতুন করে", { role: "danger", icon: "↺" }),
    cmd("practice_complete", "সম্পন্ন", { role: "speak", icon: "✓" }),
    cmd("practice_next_sentence", "পরের বাক্য", { role: "action", icon: "⏭" }),
    cmd("practice_cycle_mode", `মোড: ${layoutMode === "plain_alpha" ? "ক বর্ণানুক্রমিক" : layoutMode === "frequency_only" ? "খ স্মার্ট" : "গ +পরামর্শ"}`, {
      role: "format",
    }),
    cmd("navigate", "ফিরুন", { target: "write", role: "page", icon: "↩" }),
    ...(page === 2 ? [cmd("menu", "মেনু", { role: "nav", icon: "☰" })] : []),
    cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
  ];

  return [suggestionRow, ...smartKarRows, ...bodyRows, practiceRow6];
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
 * Phrase Board scan rows (Figure 4 layout: Row 0 = categories, Rows 1..k = 2-column phrase tiles,
 * final row = Back / Menu / Pause).
 */
export function buildPhraseBoardRows(categories = [], activeCategoryId = "needs") {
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
    cmd("navigate", "ফিরুন (লিখুন)", { target: "write", role: "page", icon: "↩" }),
    cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
    cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
  ];

  return [catRow, ...phraseRows, navRow];
}

/**
 * Settings page scan rows (every setting controllable with single switch;
 * Caregiver Mode toggle intentionally stays pointer-only so single-switch users never trap themselves).
 */
export const SETTINGS_ROW_GROUPS = [
  "🎨 দৃশ্য, বিন্যাস ও বোর্ড",
  "✨ হাইলাইট ও সুইচ লেবেল",
  "🔤 কিবোর্ডের ফন্ট ও আকার",
  "📝 লেখার ঘরের ফন্ট ও আকার",
  "⏱ স্ক্যান গতি ও অ্যাডাপটিভ",
  "🔊 শব্দ, অটো-স্পিক ও বাংলা ভয়েস",
  "↩ নেভিগেশন",
];

export function buildSettingsRows({ settings, adaptiveEnabled, hasBaseline, voiceSummary }) {
  const hlLabels = { amber: "সোনালি", cyan: "নীল", coral: "গোলাপি" };
  const szLabels = { normal: "সাধারণ", thick: "পুরু", extra: "অতিরিক্ত পুরু" };
  const themeLabels = { dark: "ডার্ক স্লেট", day: "দিনের আলো", cream: "ক্রিম", contrast: "উচ্চ কনট্রাস্ট" };
  return [
    // Group 1 (Row 0): Appearance & Board
    [
      cmd("cycle_app_theme", `থিম: ${themeLabels[settings.appTheme] || "দিনের আলো"}`, { role: "tool", icon: "🎨" }),
      cmd(
        "toggle_write_layout",
        `বিন্যাস: ${settings.writeLayout === "alphabetical" ? "বর্ণানুক্রমিক (ক, খ, গ)" : "ফ্রিকোয়েন্সি (দ্রুত)"}`,
        { role: "tool", active: settings.writeLayout === "alphabetical", icon: "⌨" }
      ),
      cmd(
        "toggle_board_mode",
        `সহজ বোর্ড: ${settings.boardMode === "simple" ? "চালু" : "বন্ধ"}`,
        { role: "tool", active: settings.boardMode === "simple", icon: "🧩" }
      ),
    ],
    // Group 1b (Row 1): Highlight & Switch Label
    [
      cmd("cycle_hl_theme", `হাইলাইট: ${hlLabels[settings.highlightTheme] || "সোনালি"}`, { role: "tool", icon: "✨" }),
      cmd("cycle_hl_size", `বর্ডার: ${szLabels[settings.highlightSize] || "পুরু"}`, { role: "tool", icon: "▢" }),
      cmd(
        "toggle_session_label",
        `সুইচ লেবেল: ${settings.sessionLabel === "foot" ? "পা (Foot)" : "হাত (Hand)"}`,
        { role: "tool", icon: "🎛" }
      ),
    ],
    // Group 2 (Row 2-3): Keyboard & Editor Fonts
    [
      cmd("cycle_kbd_font", `কিবোর্ড ফন্ট: ${settings.kbdFont}`, { role: "tool", icon: "Aa" }),
      cmd("kbd_size_down", `কিবোর্ড ছোট (${toBnDigits(settings.kbdFontSize)}px −)`, { role: "tool" }),
      cmd("kbd_size_up", `কিবোর্ড বড় (${toBnDigits(settings.kbdFontSize)}px +)`, { role: "tool" }),
    ],
    [
      cmd("cycle_editor_font", `লেখার ফন্ট: ${settings.editorFont}`, { role: "tool", icon: "Aa" }),
      cmd("editor_size_down", `লেখা ছোট (${toBnDigits(settings.editorFontSize)}px −)`, { role: "tool" }),
      cmd("editor_size_up", `লেখা বড় (${toBnDigits(settings.editorFontSize)}px +)`, { role: "tool" }),
    ],
    // Group 3 (Row 4): Scanning Speed & Adaptive
    [
      cmd("dwell_faster", `দ্রুত (${toBnDigits(Math.max(500, settings.dwellMs - 200))}ms −)`, { role: "tool", icon: "⚡" }),
      cmd("dwell_slower", `ধীর (${toBnDigits(Math.min(3000, settings.dwellMs + 200))}ms +)`, { role: "tool", icon: "🐢" }),
      cmd("start_baseline", "বেসলাইন মাপুন", { role: "tool", icon: "⏱" }),
      cmd(
        "toggle_adaptive",
        adaptiveEnabled ? "স্বয়ংক্রিয় গতি: চালু" : hasBaseline ? "স্বয়ংক্রিয় গতি: বন্ধ" : "আগে বেসলাইন মাপুন",
        { role: "tool", active: Boolean(adaptiveEnabled) }
      ),
    ],
    // Group 4 (Row 5): Sound, Auto-Speak, Gemini AI & Bangla Voice
    [
      cmd(
        "toggle_sound_feedback",
        `সুইচ শব্দ: ${settings.soundFeedback ? "চালু" : "বন্ধ"}`,
        { role: "tool", active: Boolean(settings.soundFeedback), icon: "🔔" }
      ),
      cmd(
        "toggle_auto_speak",
        `শব্দ বলবে: ${settings.autoSpeakWord ? "চালু" : "বন্ধ"}`,
        { role: "tool", active: Boolean(settings.autoSpeakWord), icon: "🗣" }
      ),
      cmd(
        "toggle_gemini",
        `AI পরামর্শ: ${settings.geminiEnabled !== false ? "চালু" : "বন্ধ"}`,
        { role: "tool", active: settings.geminiEnabled !== false, icon: "✨" }
      ),
      cmd("cycle_voice", voiceSummary?.hasBanglaVoice ? "ভয়েস বদলান" : "ভয়েস: নেই", { role: "tool", icon: "🔊" }),
      cmd("test_voice", "ভয়েস পরীক্ষা", { role: "tool", icon: "▶" }),
      cmd("test_switch", "সুইচ পরীক্ষা", { role: "tool", icon: "✓" }),
    ],
    // Global navigation
    [
      cmd("navigate", "ফিরুন (লিখুন)", { target: "write", role: "page", icon: "↩" }),
      cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
      cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
    ],
  ];
}

/**
 * Help screen global navigation scan row.
 */
export function buildHelpRows() {
  return [
    [
      cmd("navigate", "ফিরুন (লিখুন)", { target: "write", role: "page", icon: "↩" }),
      cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
      cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
    ],
  ];
}

/**
 * Build the complete scan matrix for the Write keyboard.
 * Supports both Frequency layout (default) and Alphabetical (ক, খ, গ) layout.
 * Row 0 is the suggestion bar (empty array when no suggestions — Scanner skips empty rows).
 */
export function buildWriteRows({
  page = 1,
  suggestions = [],
  suggestionPage = 0,
  writeLayout = "frequency",
  signPreview = null,
  boardMode = "full",
} = {}) {
  const allSugs = (suggestions || []).slice(0, 10);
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
        ? cmd("more_words", "আগের ৫", { role: "page", icon: "↩" })
        : cmd("more_words", "আরও শব্দ", { role: "page", icon: "➜" })
    );
  }
  const isAlpha = writeLayout === "alphabetical";
  const pageRows = isAlpha
    ? (page === 2 ? WRITE_ALPHA_PAGE_2_BASE : WRITE_ALPHA_PAGE_1)
    : (page === 2 ? WRITE_FREQ_PAGE_2_BASE : WRITE_FREQ_PAGE_1);

  const canKar = Boolean(signPreview?.canAttachSign && signPreview?.signBase);
  const canPostMark = Boolean(!canKar && signPreview?.canAttachMark && signPreview?.signBase);

  const smartKarRows = canKar ? [buildSmartKarRow(signPreview.signBase, page)] : [];
  let bodyRows = pageRows;
  if (page === 2 && canPostMark) {
    // Attach contextual ং ঃ ঁ cleanly to Row 3 (conjuncts row) on Page 2 without showing dead dots
    const markItems = buildPostMarkRow(signPreview.signBase);
    bodyRows = [pageRows[0], pageRows[1], [...pageRows[2], ...markItems], pageRows[3]];
  }
  const recoveryRow = buildWriteRecoveryRow(page, boardMode);
  return [suggestionRow, ...smartKarRows, ...bodyRows, recoveryRow];
}

/**
 * Global Menu overlay scan rows (Figure 3 bottom strip).
 * In Phase 1, Write/Back/Pause are active; future tabs clearly show their phase status
 * or open placeholder views cleanly.
 */
export function buildMenuRows() {
  return [
    [
      cmd("navigate", "লিখুন", { target: "write", role: "nav", icon: "✎" }),
      cmd("navigate", "ফ্রেজ", { target: "phrases", role: "nav", icon: "💬" }),
      cmd("navigate", "অনুশীলন", { target: "practice", role: "nav", icon: "📝" }),
      cmd("navigate", "সেটিংস", { target: "settings", role: "nav", icon: "⚙" }),
      cmd("navigate", "সাহায্য", { target: "help", role: "nav", icon: "❓" }),
      cmd("close_menu", "ফিরুন", { role: "page", icon: "↩" }),
      cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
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
