/**
 * Evaluation engine, 20-sentence Bangla coverage suite, and KLM-style predictor
 * for the Practice screen (Sections 6.3, 6.7, and 7).
 */

import { normalizeBangla } from "./bangla.js";
import { Editor } from "./editor.js";
import {
  PAGE_1_ROWS,
  PAGE_2_ROWS,
  PAGE_1_ALPHA_ROWS,
  PAGE_2_ALPHA_ROWS,
  buildWriteRows,
} from "./layout.js";
import { suggestLocal } from "./predictor.js";

/**
 * 20 real everyday Bangla sentences across needs, health, family, and school.
 * Avoids unsupported characters per Section 6.7 (digits ০–৯, comma, !, ঋ, ঢ়).
 */
export const COVERAGE_20_SENTENCES = [
  { id: 1, category: "প্রয়োজন", text: "আমি পানি খাবো।" },
  { id: 2, category: "প্রয়োজন", text: "আমার ক্ষুধা লেগেছে।" },
  { id: 3, category: "প্রয়োজন", text: "আমি বাথরুমে যাবো।" },
  { id: 4, category: "প্রয়োজন", text: "আমাকে সাহায্য করুন।" },
  { id: 5, category: "প্রয়োজন", text: "আমি বিশ্রাম নেবো।" },
  { id: 6, category: "প্রয়োজন", text: "এক গ্লাস ঠান্ডা পানি দিন।" },
  { id: 7, category: "স্বাস্থ্য", text: "ডাক্তার ডাকুন।" },
  { id: 8, category: "স্বাস্থ্য", text: "আমার খুব ব্যথা করছে।" },
  { id: 9, category: "স্বাস্থ্য", text: "আমার মাথা ব্যথা করছে।" },
  { id: 10, category: "স্বাস্থ্য", text: "আমার জ্বর এসেছে ওষুধ দিন।" },
  { id: 11, category: "স্বাস্থ্য", text: "শ্বাস নিতে কষ্ট হচ্ছে।" },
  { id: 12, category: "পরিবার", text: "মা কেমন আছেন?" },
  { id: 13, category: "পরিবার", text: "বাবা কখন আসবেন?" },
  { id: 14, category: "পরিবার", text: "আমি এখন ভালো আছি।" },
  { id: 15, category: "পরিবার", text: "দয়া করে পাশে বসুন।" },
  { id: 16, category: "পরিবার", text: "ফোনে কথা বলবো।" },
  { id: 17, category: "বিদ্যালয়", text: "আমি বই পড়বো।" },
  { id: 18, category: "বিদ্যালয়", text: "আমাকে কলম ও খাতা দিন।" },
  { id: 19, category: "বিদ্যালয়", text: "শিক্ষক আসছেন।" },
  { id: 20, category: "বিদ্যালয়", text: "আমার কাজ শেষ হয়েছে।" },
].map((s) => ({ ...s, text: normalizeBangla(s.text) }));

const graphemeSeg = new Intl.Segmenter("bn", { granularity: "grapheme" });

/**
 * Build lookup map of characters/conjuncts -> { page, row, col, charType }
 * where row is the visual scan row index (1-based inside body when Row 0 is suggestions).
 */
export function buildCharLookup(page1Rows, page2Rows) {
  const map = new Map();
  const scanPage = (rows, pageNum) => {
    rows.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        if (cell.kind === "char" && !map.has(cell.output)) {
          map.set(cell.output, {
            page: pageNum,
            row: rIdx + 1,
            col: cIdx,
            charType: cell.charType,
            output: cell.output,
          });
        } else if (cell.kind === "cmd" && cell.cmd === "space" && !map.has(" ")) {
          map.set(" ", { page: pageNum, row: rIdx + 1, col: cIdx, charType: "space", output: " " });
        }
      });
    });
  };
  scanPage(page1Rows, 1);
  scanPage(page2Rows, 2);
  return map;
}

/**
 * Decompose a normalized Bangla string into exact keystrokes available on the inventory,
 * preferring ready-made conjunct keys on Page 2 when present, otherwise codepoint-by-codepoint.
 */
export function decomposeSentenceToKeys(sentence, lookupMap) {
  const text = normalizeBangla(sentence);
  const steps = [];
  let i = 0;

  // Multi-codepoint conjunct keys available directly on Page 2
  const conjunctKeys = [...lookupMap.keys()]
    .filter((k) => k.length > 1)
    .sort((a, b) => b.length - a.length);

  while (i < text.length) {
    let matched = null;
    for (const conj of conjunctKeys) {
      if (text.startsWith(conj, i)) {
        matched = lookupMap.get(conj);
        i += conj.length;
        break;
      }
    }
    if (matched) {
      steps.push(matched);
      continue;
    }

    const ch = text[i];
    if (lookupMap.has(ch)) {
      steps.push(lookupMap.get(ch));
    } else {
      steps.push({ missing: true, char: ch, page: null });
    }
    i += 1;
  }
  return steps;
}

/**
 * Run the Section 6.7 coverage test across a list of sentences using the real Editor.
 */
export function verifySentenceCoverage(sentences, EditorClass) {
  const lookup = buildCharLookup(PAGE_1_ROWS, PAGE_2_ROWS);
  const missingChars = [];
  let totalInputs = 0;
  let page1Inputs = 0;
  let page2Inputs = 0;
  let validationFailures = [];

  for (const item of sentences) {
    const ed = new EditorClass();
    const steps = decomposeSentenceToKeys(item.text, lookup);
    for (const st of steps) {
      if (st.missing) {
        missingChars.push({ sentenceId: item.id, char: st.char });
        continue;
      }
      totalInputs++;
      if (st.page === 1) page1Inputs++;
      else page2Inputs++;

      const res =
        st.charType === "space"
          ? ed.insertSpace()
          : ed.insertChar(st.output, st.charType);
      if (!res.ok) {
        validationFailures.push({ sentenceId: item.id, output: st.output, reason: res.reasonEn });
      }
    }
    if (ed.getPlainText() !== item.text) {
      validationFailures.push({
        sentenceId: item.id,
        expected: item.text,
        actual: ed.getPlainText(),
      });
    }
  }

  return {
    sentenceCount: sentences.length,
    allSupported: missingChars.length === 0 && validationFailures.length === 0,
    missingChars,
    validationFailures,
    totalInputs,
    page1Inputs,
    page2Inputs,
    page1SharePct: totalInputs > 0 ? Number(((page1Inputs / totalInputs) * 100).toFixed(1)) : 0,
  };
}

/**
 * Section 6.3 KLM-style scanning time estimate:
 * T_step = (r + 1)*D + (c + 1)*D + 0.5*D + 2*K
 * where r is scan index among non-empty rows, c is column index, D is dwellMs, K = 250ms.
 */
export function klmSelectionMs(activeRowIdx, colIdx, dwellMs, pressMs = 250) {
  return (activeRowIdx + 1) * dwellMs + (colIdx + 1) * dwellMs + 0.5 * dwellMs + 2 * pressMs;
}

/**
 * Predict KLM time & physical presses for typing `sentence` under layoutMode
 * ("plain_alpha" | "frequency_only" | "frequency_prediction").
 */
export function predictKlmSentence({
  sentence,
  layoutMode = "frequency_prediction",
  words = [],
  bigram = {},
  dwellMs = 1000,
  pressMs = 250,
}) {
  const text = normalizeBangla(sentence);
  const isAlpha = layoutMode === "plain_alpha";
  const usePrediction = layoutMode === "frequency_prediction";
  const p1 = isAlpha ? PAGE_1_ALPHA_ROWS : PAGE_1_ROWS;
  const p2 = isAlpha ? PAGE_2_ALPHA_ROWS : PAGE_2_ROWS;
  const lookup = buildCharLookup(p1, p2);

  // Locate page-switch keys (row 5 col 4 -> idx 4 on p1, row 5 col 3 -> idx 3 on p2)
  const page2Key = { row: 5, col: 4 };
  const page1Key = { row: 5, col: 3 };

  let totalMs = 0;
  let totalSelections = 0;
  let currentPage = 1;

  // Split sentence into words + trailing punctuation while simulating typing cleanly
  let built = "";
  const segs = text.split(" ");

  for (let wi = 0; wi < segs.length; wi++) {
    const token = segs[wi];
    const hasTrailingSpace = wi < segs.length - 1;
    // Separate trailing punctuation (। or ?) so word prediction can still match the word root
    const punctMatch = token.match(/^(.+?)([।?])$/);
    const wordCore = punctMatch ? punctMatch[1] : token;
    const trailingPunct = punctMatch ? punctMatch[2] : "";

    const prevWord = built.trim().split(" ").pop() || "";
    const wordSteps = decomposeSentenceToKeys(wordCore, lookup);
    let acceptedByPrediction = false;

    // Check if prediction offers `wordCore` either at prefix="" or mid-word
    let prefix = "";
    for (let si = 0; si < wordSteps.length; si++) {
      if (usePrediction) {
        const sugs = suggestLocal(prefix, prevWord, words, bigram, 5);
        const sugIdx = sugs.indexOf(wordCore);
        if (sugIdx !== -1) {
          // Row 0 is active row index 0 when suggestions are visible!
          // If currently on Page 2, return to Page 1 or pick Row 0 directly (Row 0 exists on both!)
          totalMs += klmSelectionMs(0, sugIdx, dwellMs, pressMs);
          totalSelections += 1;
          built += wordCore + " ";
          acceptedByPrediction = true;
          break;
        }
      }

      const st = wordSteps[si];
      if (st.missing) continue;
      if (st.page !== currentPage) {
        const switchPos = currentPage === 1 ? page2Key : page1Key;
        const hasRow0 = usePrediction && suggestLocal(prefix, prevWord, words, bigram, 5).length > 0;
        const activeRow = hasRow0 ? switchPos.row : switchPos.row - 1;
        totalMs += klmSelectionMs(activeRow, switchPos.col, dwellMs, pressMs);
        totalSelections += 1;
        currentPage = st.page;
      }

      const hasRow0 = usePrediction && suggestLocal(prefix, prevWord, words, bigram, 5).length > 0;
      const activeRow = hasRow0 ? st.row : st.row - 1;
      totalMs += klmSelectionMs(activeRow, st.col, dwellMs, pressMs);
      totalSelections += 1;
      prefix += st.output;
    }

    if (!acceptedByPrediction) {
      built += wordCore;
      if (hasTrailingSpace && !trailingPunct) {
        const sp = lookup.get(" ");
        const hasRow0 = usePrediction && suggestLocal(prefix, prevWord, words, bigram, 5).length > 0;
        totalMs += klmSelectionMs(hasRow0 ? sp.row : sp.row - 1, sp.col, dwellMs, pressMs);
        totalSelections += 1;
        built += " ";
      }
    }

    if (trailingPunct) {
      // Notice accepting prediction adds a trailing space; real users type punct cleanly
      const pSt = lookup.get(trailingPunct);
      if (pSt) {
        if (pSt.page !== currentPage) {
          const switchPos = currentPage === 1 ? page2Key : page1Key;
          totalMs += klmSelectionMs(switchPos.row - 1, switchPos.col, dwellMs, pressMs);
          totalSelections += 1;
          currentPage = pSt.page;
        }
        const hasRow0 = usePrediction && suggestLocal("", wordCore, words, bigram, 5).length > 0;
        totalMs += klmSelectionMs(hasRow0 ? pSt.row : pSt.row - 1, pSt.col, dwellMs, pressMs);
        totalSelections += 1;
      }
      built += trailingPunct + (hasTrailingSpace ? " " : "");
    }
  }

  return {
    estimatedMs: Math.round(totalMs),
    estimatedSelections: totalSelections,
    estimatedPresses: totalSelections * 2,
  };
}

/**
 * Exact KLM simulation for the Smart Write keyboard (with dynamic Smart Kar Row,
 * clean 26-consonant Page 1, and optional prediction).
 */
export function predictSmartWriteKlmSentence({
  sentence,
  words = [],
  bigram = {},
  dwellMs = 1000,
  pressMs = 250,
  writeLayout = "frequency",
  usePrediction = true,
  boardMode = "full",
}) {
  const text = normalizeBangla(sentence);
  const ed = new Editor();
  let totalMs = 0;
  let totalSelections = 0;
  let currentPage = 1;

  const findInRows = (rows, pred) => {
    let activeIdx = 0;
    for (let r = 0; r < rows.length; r++) {
      if (!rows[r] || rows[r].length === 0) continue;
      for (let c = 0; c < rows[r].length; c++) {
        if (pred(rows[r][c])) {
          return { activeRow: activeIdx, col: c, item: rows[r][c] };
        }
      }
      activeIdx++;
    }
    return null;
  };

  // Tokenize sentence using known 8 conjuncts on Page 2 and explicit 1-tap fola suffixes
  const knownConj = ["ক্ষ", "জ্ঞ", "ন্দ", "ন্ত", "স্ত", "ঙ্গ", "ত্র", "দ্ধ"];
  const folaSuffixes = ["\u09CD\u09AF", "\u09CD\u09B0", "\u09CD\u09AC"];
  const splitTokens = (core) => {
    const out = [];
    let i = 0;
    while (i < core.length) {
      let matched = null;
      for (const conj of knownConj) {
        if (core.startsWith(conj, i)) {
          matched = conj;
          break;
        }
      }
      if (!matched && out.length > 0 && /[\u0995-\u09B9\u09DC-\u09DF]$/.test(out[out.length - 1])) {
        for (const fola of folaSuffixes) {
          if (core.startsWith(fola, i)) {
            matched = fola;
            break;
          }
        }
      }
      if (matched) {
        out.push(matched);
        i += matched.length;
      } else {
        out.push(core[i]);
        i += 1;
      }
    }
    return out;
  };

  const getRows = (page, sugs, karPage = 0) =>
    buildWriteRows({
      page,
      karPage,
      suggestions: sugs,
      writeLayout,
      signPreview: ed.getSignPreviewState(),
      boardMode,
    });

  const selectTarget = (pred) => {
    const sugs = usePrediction
      ? suggestLocal(ed.getPrefix(), ed.getPrevWord(), words, bigram, 5)
      : [];
    let rows = getRows(currentPage, sugs, 0);
    let pos = findInRows(rows, pred);
    if (!pos) {
      // Check Smart Kar Page 2 (আরও কার) if available before switching letter page
      const karMore = findInRows(rows, (k) => k.kind === "cmd" && k.cmd === "kar_more");
      if (karMore) {
        const karRowsP2 = getRows(currentPage, sugs, 1);
        const posP2 = findInRows(karRowsP2, pred);
        if (posP2) {
          totalMs += klmSelectionMs(karMore.activeRow, karMore.col, dwellMs, pressMs);
          totalSelections += 1;
          totalMs += klmSelectionMs(posP2.activeRow, posP2.col, dwellMs, pressMs);
          totalSelections += 1;
          return posP2.item;
        }
      }
      const targetCmd = currentPage === 1 ? "page2" : "page1";
      const sw = findInRows(rows, (k) => k.kind === "cmd" && k.cmd === targetCmd);
      if (!sw) return null;
      totalMs += klmSelectionMs(sw.activeRow, sw.col, dwellMs, pressMs);
      totalSelections += 1;
      currentPage = currentPage === 1 ? 2 : 1;
      rows = getRows(currentPage, sugs, 0);
      pos = findInRows(rows, pred);
    }
    if (!pos) return null;
    totalMs += klmSelectionMs(pos.activeRow, pos.col, dwellMs, pressMs);
    totalSelections += 1;
    return pos.item;
  };

  const segs = text.split(" ");
  for (let wi = 0; wi < segs.length; wi++) {
    const token = segs[wi];
    const hasTrailingSpace = wi < segs.length - 1;
    const punctMatch = token.match(/^(.+?)([।?])$/);
    const wordCore = punctMatch ? punctMatch[1] : token;
    const trailingPunct = punctMatch ? punctMatch[2] : "";

    const chars = splitTokens(wordCore);
    let accepted = false;
    for (let si = 0; si < chars.length; si++) {
      const sugs = usePrediction
        ? suggestLocal(ed.getPrefix(), ed.getPrevWord(), words, bigram, 5)
        : [];
      if (sugs.includes(wordCore)) {
        const sugItem = selectTarget((k) => k.kind === "suggestion" && k.word === wordCore);
        if (sugItem) {
          ed.acceptSuggestion(sugItem.word);
          accepted = true;
          break;
        }
      }
      const ch = chars[si];
      const item = selectTarget((k) => k.kind === "char" && k.output === ch);
      if (item) {
        ed.insertChar(item.output, item.charType);
      }
    }

    if (!accepted && hasTrailingSpace && !trailingPunct) {
      const sp = selectTarget((k) => k.kind === "cmd" && k.cmd === "space");
      if (sp) ed.insertSpace();
    }

    if (trailingPunct) {
      const p = selectTarget((k) => k.kind === "char" && k.output === trailingPunct);
      if (p) ed.insertChar(p.output, p.charType);
    }
  }

  return {
    estimatedMs: Math.round(totalMs),
    estimatedSelections: totalSelections,
    estimatedPresses: totalSelections * 2,
    text: ed.getPlainText().trim(),
  };
}

/**
 * Simple Levenshtein edit distance over Bangla grapheme clusters for uncorrected errors.
 */
export function graphemeEditDistance(aStr, bStr) {
  const a = [...graphemeSeg.segment(normalizeBangla(aStr))].map((s) => s.segment);
  const b = [...graphemeSeg.segment(normalizeBangla(bStr))].map((s) => s.segment);
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

/**
 * Section 7 Evaluation Metrics — keeps text-selection savings and switch-activation
 * savings strictly separate.
 */
export function computeTrialMetrics({
  target,
  typed,
  elapsedMs,
  selectedItems,
  physicalPresses,
  correctedErrors,
  plainBaselinePresses,
}) {
  const targetGraphemes = [...graphemeSeg.segment(normalizeBangla(target))].length;
  const typedGraphemes = [...graphemeSeg.segment(normalizeBangla(typed))].length;
  const mins = Math.max(elapsedMs, 1000) / 60000;
  const cpm = Number((typedGraphemes / mins).toFixed(1));
  const uncorrectedErrors = graphemeEditDistance(target.trim(), typed.trim());

  const textSelectionSavingsPct =
    typedGraphemes > 0 && targetGraphemes > 0
      ? Number((((targetGraphemes - selectedItems) / targetGraphemes) * 100).toFixed(1))
      : 0;

  const switchActivationSavingsPct =
    typedGraphemes > 0 && plainBaselinePresses > 0
      ? Number((((plainBaselinePresses - physicalPresses) / plainBaselinePresses) * 100).toFixed(1))
      : 0;

  return {
    targetGraphemes,
    typedGraphemes,
    elapsedSec: Number((elapsedMs / 1000).toFixed(1)),
    cpm,
    selectedItems,
    physicalPresses,
    correctedErrors,
    uncorrectedErrors,
    textSelectionSavingsPct,
    switchActivationSavingsPct,
  };
}
