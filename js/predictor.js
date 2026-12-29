/**
 * Local Bangla word prediction engine (Section 6.6) with optional per-user sequence learning.
 *
 * Calibrated ranking order:
 * 1. Confirmed personal bigram (userBg >= 2): 2_000_000 + userBg*25_000 + sharedBg*10_000 + ...
 * 2. Single-tap personal bigram (userBg === 1): strong boost without letting one typo beat core pairs
 * 3. Shared lexicon bigram (sharedBg > 0): 1_000_000 + sharedBg*10_000 + ...
 * 4. Personal word count + shared unigram frequency (fallback & tie-breaker)
 * Cold start (no personal data) is 100% identical to the shared lexicon.
 */

import { normalizeBangla } from "./bangla.js";
import { BIGRAM_SEP } from "./personal_model.js";
import { getTimeAwareTopWords } from "./usage.js";

const DEFAULT_STARTERS = ["আমি", "আমার", "আমাকে", "ডাক্তার", "মা"];

/**
 * Return up to k word suggestions matching `prefix` given `prevWord`.
 * Optional `timeUsage` applies ONLY at sentence start (empty prefix & empty prevWord).
 */
export function suggestLocal(
  prefix,
  prevWord,
  words = [],
  bigram = {},
  k = 5,
  personal = null,
  timeUsage = null,
  nowDate = new Date()
) {
  let cleanPrefix = normalizeBangla(prefix).trim();
  let cleanPrev = normalizeBangla(prevWord).trim();

  const personalWords = personal?.words && typeof personal.words === "object" ? personal.words : null;
  const personalBigrams = personal?.bigrams && typeof personal.bigrams === "object" ? personal.bigrams : null;

  const hasSharedWords = Array.isArray(words) && words.length > 0;
  const hasPersonalWords = personalWords && Object.keys(personalWords).length > 0;
  if (!hasSharedWords && !hasPersonalWords) return [];

  // After sentence-ending punctuation (। or ?), reset context to fresh sentence starters
  if (/[।?]$/.test(cleanPrefix) || (!cleanPrefix && /[।?]$/.test(cleanPrev))) {
    cleanPrefix = "";
    cleanPrev = "";
  }

  // Merge shared lexicon words with any newly learned personal words
  const freqMap = new Map();
  if (hasSharedWords) {
    for (const w of words) {
      freqMap.set(w.t, Number(w.f) || 1);
    }
  }
  if (hasPersonalWords) {
    for (const pw of Object.keys(personalWords)) {
      if (!freqMap.has(pw)) freqMap.set(pw, 1);
    }
  }

  // At the very start of an empty message (or new sentence), offer top everyday AAC starters
  if (!cleanPrefix && !cleanPrev) {
    const timeRanked = timeUsage ? getTimeAwareTopWords(timeUsage, { date: nowDate, limit: k }) : [];
    const starters = [];
    // Time-aware picks (>= 3 total uses) take priority ONLY at sentence start
    for (const tw of timeRanked) {
      if (starters.length >= k) break;
      if (freqMap.has(tw) && !starters.includes(tw)) starters.push(tw);
    }
    for (const dw of DEFAULT_STARTERS) {
      if (starters.length >= k) break;
      if (freqMap.has(dw) && !starters.includes(dw)) starters.push(dw);
    }
    if (hasPersonalWords) {
      const topPersonal = Object.entries(personalWords)
        .sort((a, b) => b[1] - a[1])
        .map(([t]) => t);
      for (const pw of topPersonal) {
        if (starters.length >= k) break;
        if (freqMap.has(pw) && !starters.includes(pw)) starters.push(pw);
      }
    }
    for (const w of words) {
      if (starters.length >= k) break;
      if (!starters.includes(w.t)) starters.push(w.t);
    }
    return starters.slice(0, k);
  }

  const candidates = [];
  for (const [t, f] of freqMap.entries()) {
    if (t.startsWith(cleanPrefix)) candidates.push({ t, f });
  }
  if (candidates.length === 0) return [];

  const score = (w) => {
    const sharedBg = cleanPrev ? Number(bigram[`${cleanPrev} ${w.t}`]) || 0 : 0;
    const userBg =
      cleanPrev && personalBigrams
        ? Number(personalBigrams[`${cleanPrev}${BIGRAM_SEP}${w.t}`]) || 0
        : 0;
    const userFreq = personalWords ? Number(personalWords[w.t]) || 0 : 0;
    const freqBoost = userFreq * 500 + w.f;

    if (userBg >= 2) {
      return 2_000_000 + userBg * 25_000 + sharedBg * 10_000 + freqBoost;
    }
    if (userBg === 1) {
      return 1_000_000 + Math.max(sharedBg, 3) * 10_000 + 5_000 + freqBoost;
    }
    if (sharedBg > 0) {
      return 1_000_000 + sharedBg * 10_000 + freqBoost;
    }
    return freqBoost;
  };

  return candidates
    .slice()
    .sort((a, b) => score(b) - score(a))
    .slice(0, k)
    .map((w) => w.t);
}

/**
 * Merge instant local suggestions with optional Gemini AI suggestions.
 * Keeps top `maxLocalLead` local picks FIRST so Row 0 muscle memory never jumps,
 * then weaves unique Gemini suggestions, then fills remaining slots with local picks.
 */
export function mergeSuggestions(
  localList = [],
  geminiList = [],
  { maxLocalLead = 3, maxTotal = 10 } = {}
) {
  const seen = new Set();
  const out = [];
  const pushUnique = (w) => {
    const clean = normalizeBangla(w || "").trim();
    if (!clean || seen.has(clean) || out.length >= maxTotal) return;
    seen.add(clean);
    out.push(clean);
  };

  const leadCount = Math.min(maxLocalLead, localList.length);
  for (let i = 0; i < leadCount; i++) pushUnique(localList[i]);
  for (const gw of geminiList || []) pushUnique(gw);
  for (let i = leadCount; i < localList.length; i++) pushUnique(localList[i]);
  return out;
}

/**
 * Load words_bn.json and bigram_bn.json and normalize keys/terms once at startup.
 */
export async function loadLexicon({
  wordsUrl = "./data/words_bn.json",
  bigramUrl = "./data/bigram_bn.json",
  fetcher = (...args) => fetch(...args),
} = {}) {
  const [wordsRes, bigramRes] = await Promise.all([
    fetcher(wordsUrl),
    fetcher(bigramUrl),
  ]);
  if (!wordsRes.ok || !bigramRes.ok) {
    throw new Error(`Lexicon load failed: ${wordsRes.status}/${bigramRes.status}`);
  }
  const rawWords = await wordsRes.json();
  const rawBigram = await bigramRes.json();

  const words = Array.isArray(rawWords)
    ? rawWords
        .filter((w) => w && typeof w.t === "string")
        .map((w) => ({ t: normalizeBangla(w.t), f: Number(w.f) || 1 }))
    : [];

  const bigram = {};
  if (rawBigram && typeof rawBigram === "object") {
    for (const [pair, count] of Object.entries(rawBigram)) {
      bigram[normalizeBangla(pair)] = Number(count) || 0;
    }
  }

  return { words, bigram };
}
