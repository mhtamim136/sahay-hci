/**
 * Grapheme-aware rich-text editor (one editor module owns all text & formatting).
 *
 * - Cursor stays at the end (MVP rule, Section 6.2).
 * - Grapheme segmentation via Intl.Segmenter("bn") keeps conjuncts & vowel signs whole.
 * - Backspace deletes exactly ONE grapheme cluster.
 * - Undo restores full previous snapshot (including whole-word suggestion acceptance & Clear).
 * - Tracks selectionIds so anytime corrections (backspace/undo) mark prior selections undone.
 */

import { normalizeBangla } from "./bangla.js";

const segmenter = new Intl.Segmenter("bn", { granularity: "grapheme" });

const RE_CONSONANT = /^[\u0995-\u09B9\u09DC-\u09DF]$/;
const RE_INDEP_VOWEL = /^[\u0985-\u0994]$/;
const RE_VOWEL_SIGN = /^[\u09BE-\u09C4\u09C7-\u09C8\u09CB-\u09CC]$/;
const CH_HASANTA = "\u09CD";

export class Editor {
  constructor({ onSelectionUndone = null } = {}) {
    this.chars = []; // { ch, bold, italic, underline, selectionId }
    this.undoStack = [];
    this.version = 0;
    this.activeStyle = { bold: false, italic: false, underline: false };
    this.onSelectionUndone = onSelectionUndone;
    this._lastWasSugSpace = false;
  }

  getPlainText() {
    return this.chars.map((c) => c.ch).join("");
  }

  isEmpty() {
    return this.chars.length === 0;
  }

  getGraphemes() {
    const text = this.getPlainText();
    if (!text) return [];
    return [...segmenter.segment(text)];
  }

  /**
   * Returns style-coalesced runs aligned strictly on grapheme boundaries
   * so Bangla conjuncts are never split across formatting tags.
   */
  getRuns() {
    const segs = this.getGraphemes();
    if (segs.length === 0) return [];
    const runs = [];
    for (const seg of segs) {
      const start = seg.index;
      const firstChar = this.chars[start];
      const style = {
        bold: Boolean(firstChar?.bold),
        italic: Boolean(firstChar?.italic),
        underline: Boolean(firstChar?.underline),
      };
      const prevRun = runs[runs.length - 1];
      if (
        prevRun &&
        prevRun.bold === style.bold &&
        prevRun.italic === style.italic &&
        prevRun.underline === style.underline
      ) {
        prevRun.text += seg.segment;
      } else {
        runs.push({ text: seg.segment, ...style });
      }
    }
    return runs;
  }

  getActiveStyle() {
    return { ...this.activeStyle };
  }

  toggleStyle(prop) {
    if (!["bold", "italic", "underline"].includes(prop)) return this.getActiveStyle();
    this.activeStyle[prop] = !this.activeStyle[prop];
    return this.getActiveStyle();
  }

  clearActiveStyle() {
    this.activeStyle = { bold: false, italic: false, underline: false };
    return this.getActiveStyle();
  }

  /**
   * Resets activeStyle AND strips bold/italic/underline from existing text (undoable).
   */
  clearAllFormatting() {
    const hasCharStyle = this.chars.some((c) => c.bold || c.italic || c.underline);
    const hasActiveStyle = this.activeStyle.bold || this.activeStyle.italic || this.activeStyle.underline;
    if (!hasCharStyle && !hasActiveStyle) return false;
    if (hasCharStyle) {
      this._pushUndoSnapshot([]);
      this.chars = this.chars.map((c) => ({ ...c, bold: false, italic: false, underline: false }));
      this.version++;
    }
    this.activeStyle = { bold: false, italic: false, underline: false };
    return true;
  }

  /**
   * Apply activeStyle (or a specific toggle) to the last typed/completed word.
   */
  applyStyleToLastWord(stylePatch = null) {
    if (this.chars.length === 0) return false;
    let end = this.chars.length;
    while (end > 0 && this.chars[end - 1].ch === " ") end--;
    if (end === 0) return false;
    let start = end;
    while (start > 0 && this.chars[start - 1].ch !== " ") start--;

    this._pushUndoSnapshot([]);
    const nextStyle = stylePatch ? { ...this.activeStyle, ...stylePatch } : this.activeStyle;
    for (let i = start; i < end; i++) {
      this.chars[i] = {
        ...this.chars[i],
        bold: Boolean(nextStyle.bold),
        italic: Boolean(nextStyle.italic),
        underline: Boolean(nextStyle.underline),
      };
    }
    this.version++;
    return true;
  }

  /**
   * Prefix = text after the last space (currently being typed).
   */
  getPrefix() {
    const text = this.getPlainText();
    const lastSpace = text.lastIndexOf(" ");
    return lastSpace === -1 ? text : text.slice(lastSpace + 1);
  }

  /**
   * PrevWord = the completed word immediately before the current prefix.
   */
  getPrevWord() {
    const text = this.getPlainText();
    const lastSpace = text.lastIndexOf(" ");
    if (lastSpace === -1) return "";
    const before = text.slice(0, lastSpace).trimEnd();
    if (!before) return "";
    const prevSpace = before.lastIndexOf(" ");
    return prevSpace === -1 ? before : before.slice(prevSpace + 1);
  }

  /**
   * Returns contextual preview state for vowel-sign / hasanta / chandrabindu keys.
   * When a consonant or consonant cluster ends the text, vowel signs dynamically
   * preview attached to that exact consonant (e.g., ম -> মা, মে, মি, ম্).
   */
  getSignPreviewState() {
    const len = this.chars.length;
    if (len === 0) {
      return { signBase: null, canAttachSign: false, canAttachMark: false };
    }
    const prev = this.chars[len - 1].ch;
    if (RE_CONSONANT.test(prev)) {
      let start = len - 1;
      while (
        start >= 2 &&
        this.chars[start - 1].ch === CH_HASANTA &&
        RE_CONSONANT.test(this.chars[start - 2].ch)
      ) {
        start -= 2;
      }
      const cluster = this.chars.slice(start, len).map((c) => c.ch).join("");
      return { signBase: cluster, canAttachSign: true, canAttachMark: true };
    }
    if (RE_INDEP_VOWEL.test(prev) || RE_VOWEL_SIGN.test(prev)) {
      const segs = this.getGraphemes();
      const lastSeg = segs.length ? segs[segs.length - 1].segment : prev;
      return { signBase: lastSeg, canAttachSign: false, canAttachMark: true };
    }
    return { signBase: null, canAttachSign: false, canAttachMark: false };
  }

  canInsertChar(char, charType = "consonant") {
    const prev = this.chars.length ? this.chars[this.chars.length - 1].ch : "";
    if (charType === "sign") {
      if (RE_CONSONANT.test(prev)) return { ok: true };
      if (!prev || prev === " " || prev === "।" || prev === "?") {
        return {
          ok: false,
          reasonBn: "স্বরচিহ্ন (কার) শব্দের শুরুতে বসে না — আগে একটি ব্যঞ্জনবর্ণ দিন।",
          reasonEn: "Vowel sign needs a consonant before it.",
        };
      }
      if (prev === CH_HASANTA) {
        return {
          ok: false,
          reasonBn: "হসন্ত (ক্)-এর পর স্বরচিহ্ন বসে না — একটি ব্যঞ্জনবর্ণ দিন।",
          reasonEn: "A consonant must follow hasanta, not a vowel sign.",
        };
      }
      return {
        ok: false,
        reasonBn: "স্বরচিহ্নের ঠিক আগে একটি ব্যঞ্জনবর্ণ প্রয়োজন।",
        reasonEn: "Vowel sign can only attach to a consonant.",
      };
    }

    if (charType === "hasanta") {
      if (RE_CONSONANT.test(prev)) return { ok: true };
      return {
        ok: false,
        reasonBn: "হসন্ত (ক্) কেবল ব্যঞ্জনবর্ণের পরেই যুক্তাক্ষর গড়তে বসে।",
        reasonEn: "Hasanta can only follow a consonant.",
      };
    }

    if (charType === "fola") {
      if (RE_CONSONANT.test(prev)) return { ok: true };
      return {
        ok: false,
        reasonBn: "ফলা (য/র/ব-ফলা) যুক্ত করতে আগে একটি ব্যঞ্জনবর্ণ দিন।",
        reasonEn: "Fola (্য, ্র, ্ব) can only follow a consonant.",
      };
    }

    if (charType === "chandrabindu" || charType === "post_mark") {
      if (RE_CONSONANT.test(prev) || RE_INDEP_VOWEL.test(prev) || RE_VOWEL_SIGN.test(prev)) {
        return { ok: true };
      }
      return {
        ok: false,
        reasonBn:
          charType === "chandrabindu"
            ? "চন্দ্রবিন্দু (ঁ) বসাতে আগে একটি বর্ণ বা স্বরচিহ্ন প্রয়োজন।"
            : "অনুস্বার / বিসর্গ বসাতে আগে একটি বর্ণ বা স্বরচিহ্ন প্রয়োজন।",
        reasonEn: "Modifier needs a letter or vowel sign before it.",
      };
    }

    return { ok: true };
  }

  insertChar(rawChar, charType = "consonant", selectionId = null) {
    const str = normalizeBangla(rawChar);
    const check = this.canInsertChar(str, charType);
    if (!check.ok) {
      return { ok: false, changed: false, ...check };
    }

    this._pushUndoSnapshot(selectionId != null ? [selectionId] : []);
    // Trim automatic trailing suggestion space if the user immediately types sentence punctuation
    if (
      this._lastWasSugSpace &&
      (str === "।" || str === "?") &&
      this.chars.length > 0 &&
      this.chars[this.chars.length - 1].ch === " "
    ) {
      this.chars.pop();
    }
    this._lastWasSugSpace = false;
    this._appendString(str, this.activeStyle, selectionId);
    this.version++;
    return { ok: true, changed: true, text: this.getPlainText() };
  }

  insertSpace(selectionId = null) {
    return this.insertChar(" ", "space", selectionId);
  }

  /**
   * Accepts a suggested whole word: replaces current prefix, appends one trailing space.
   * Never concatenates onto the prefix (Section 6.2).
   */
  acceptSuggestion(rawWord, selectionId = null) {
    const word = normalizeBangla(rawWord).trim();
    if (!word) return { ok: false, changed: false };

    const text = this.getPlainText();
    const lastSpace = text.lastIndexOf(" ");
    const prefixStart = lastSpace === -1 ? 0 : lastSpace + 1;

    // Inherit prefix start style if prefix exists, else activeStyle
    const style =
      prefixStart < this.chars.length
        ? {
            bold: this.chars[prefixStart].bold,
            italic: this.chars[prefixStart].italic,
            underline: this.chars[prefixStart].underline,
          }
        : this.activeStyle;

    this._pushUndoSnapshot(selectionId != null ? [selectionId] : []);
    this.chars.length = prefixStart;
    this._appendString(word + " ", style, selectionId);
    this._lastWasSugSpace = true;
    this.version++;
    return { ok: true, changed: true, text: this.getPlainText() };
  }

  /**
   * Deletes exactly ONE whole grapheme cluster (Section 6.2).
   */
  backspace() {
    const segs = this.getGraphemes();
    if (segs.length === 0) return { ok: false, changed: false, deleted: "" };

    const lastSeg = segs[segs.length - 1];
    this._pushUndoSnapshot([]);
    const removed = this.chars.splice(lastSeg.index, lastSeg.segment.length);
    this.version++;

    const undoneIds = this._collectUniqueIds(removed);
    if (undoneIds.length && typeof this.onSelectionUndone === "function") {
      this.onSelectionUndone(undoneIds, "backspace");
    }
    return {
      ok: true,
      changed: true,
      deleted: lastSeg.segment,
      undoneIds,
      text: this.getPlainText(),
    };
  }

  /**
   * Restores the exact snapshot from before the previous editing action.
   */
  undo() {
    if (this.undoStack.length === 0) {
      return { ok: false, changed: false, text: this.getPlainText() };
    }
    const snap = this.undoStack.pop();
    this.chars = snap.chars.map((c) => ({ ...c }));
    this.activeStyle = { ...snap.activeStyle };
    this.version++;

    if (snap.addedIds.length && typeof this.onSelectionUndone === "function") {
      this.onSelectionUndone(snap.addedIds, "undo");
    }
    return {
      ok: true,
      changed: true,
      undoneIds: snap.addedIds,
      text: this.getPlainText(),
    };
  }

  clearAll() {
    if (this.chars.length === 0) return { ok: false, changed: false };
    this._pushUndoSnapshot([]);
    this.chars = [];
    this.activeStyle = { bold: false, italic: false, underline: false };
    this._lastWasSugSpace = false;
    this.version++;
    return { ok: true, changed: true, text: "" };
  }

  _appendString(str, style, selectionId) {
    for (let i = 0; i < str.length; i++) {
      this.chars.push({
        ch: str[i],
        bold: Boolean(style.bold),
        italic: Boolean(style.italic),
        underline: Boolean(style.underline),
        selectionId,
      });
    }
  }

  _pushUndoSnapshot(addedIds) {
    this.undoStack.push({
      chars: this.chars.map((c) => ({ ...c })),
      activeStyle: { ...this.activeStyle },
      addedIds: [...addedIds],
    });
    if (this.undoStack.length > 80) {
      this.undoStack.shift();
    }
  }

  _collectUniqueIds(entries) {
    const seen = new Set();
    for (const e of entries) {
      if (e.selectionId != null) seen.add(e.selectionId);
    }
    return [...seen];
  }
}
