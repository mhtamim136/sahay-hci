/**
 * Bangla frequency-ordered keyboard layouts (Section 6.7 frozen inventory)
 * plus safe recovery/navigation rows.
 *
 * Every Bangla string is normalized to Unicode NFC.
 * Vowel signs keep display label ("কা", "কি"...) separate from output value ("\u09BE", "\u09BF"...).
 */

import { normalizeBangla } from "./bangla.js";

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
    key("\u0982", "\u0982", "post_mark"),
    key("\u0983", "\u0983", "post_mark"),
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
 * Row 6 on Write: error-recovery, text formatting, PDF/Word export, and quick pause.
 */
export function buildWriteRecoveryRow(page = 1) {
  if (page === 2) {
    return [
      cmd("undo", "বাতিল", { role: "undo", icon: "↶" }),
      cmd("format_menu", "B I U ফরম্যাট", { role: "format", icon: "✎" }),
      cmd("clear_prompt", "সব মুছুন", { role: "danger", icon: "🗑" }),
      cmd("menu", "মেনু", { role: "nav", icon: "☰" }),
      cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
    ];
  }
  return [
    cmd("undo", "বাতিল", { role: "undo", icon: "↶" }),
    cmd("format_menu", "B I U ফরম্যাট", { role: "format", icon: "✎" }),
    cmd("export_pdf", "PDF", { role: "export", icon: "📄" }),
    cmd("export_docx", "Word (.docx)", { role: "export", icon: "📝" }),
    cmd("adaptive_menu", "অ্যাডাপটিভ গতি", { role: "nav", icon: "⚡" }),
    cmd("clear_prompt", "সব মুছুন", { role: "danger", icon: "🗑" }),
    cmd("pause", "বিরতি", { role: "nav", icon: "⏸" }),
  ];
}

/**
 * Scannable Formatting overlay rows (Bold, Italic, Underline, Apply to last word, Clear, Back).
 */
export function buildFormatMenuRows(activeStyle = { bold: false, italic: false, underline: false }) {
  return [
    [
      cmd("toggle_bold", `গাঢ় Bold (${activeStyle.bold ? "চালু" : "বন্ধ"})`, {
        role: activeStyle.bold ? "speak" : "format",
        icon: "B",
      }),
      cmd("toggle_italic", `বাঁকা Italic (${activeStyle.italic ? "চালু" : "বন্ধ"})`, {
        role: activeStyle.italic ? "speak" : "format",
        icon: "I",
      }),
      cmd("toggle_underline", `দাগ Underline (${activeStyle.underline ? "চালু" : "বন্ধ"})`, {
        role: activeStyle.underline ? "speak" : "format",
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
        calibrating ? "Baseline চলছে…" : "Baseline মাপুন (১০টি)",
        { role: "action", icon: "⏱" }
      ),
      cmd(
        "toggle_adaptive",
        enabled
          ? "অ্যাডাপটিভ গতি: চালু"
          : hasBaseline
            ? "অ্যাডাপটিভ গতি: বন্ধ"
            : "অ্যাডাপটিভ (আগে Baseline)",
        { role: enabled ? "speak" : "nav", icon: "⚡" }
      ),
      cmd("reset_dwell", "গতি ১.০ সে. রিসেট", { role: "undo", icon: "↺" }),
      cmd("close_overlay", "↩ ফিরে যান", { role: "page" }),
    ],
  ];
}

/**
 * Build the complete scan matrix for the Write keyboard.
 * Row 0 is the suggestion bar (empty array when no suggestions — Scanner skips empty rows).
 */
export function buildWriteRows({ page = 1, suggestions = [] } = {}) {
  const suggestionRow = (suggestions || []).slice(0, 5).map((word) => ({
    kind: "suggestion",
    word: nfc(word),
    display: nfc(word),
  }));
  const bodyRows = page === 2 ? PAGE_2_ROWS : PAGE_1_ROWS;
  const recoveryRow = buildWriteRecoveryRow(page);
  return [suggestionRow, ...bodyRows, recoveryRow];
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
