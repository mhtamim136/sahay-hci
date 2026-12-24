/**
 * Local offline Bangla word prediction engine (Section 6.6).
 *
 * Uses unigram frequencies (data/words_bn.json) + bigram context
 * (data/bigram_bn.json), with canonical Bangla normalization.
 */

import { normalizeBangla } from "./bangla.js";

const DEFAULT_STARTERS = ["আমি", "আমার", "আমাকে", "ডাক্তার", "মা"];

/**
 * Return up to k word suggestions matching `prefix` given `prevWord`.
 */
export function suggestLocal(prefix, prevWord, words = [], bigram = {}, k = 5) {
  let cleanPrefix = normalizeBangla(prefix).trim();
  let cleanPrev = normalizeBangla(prevWord).trim();

  if (!Array.isArray(words) || words.length === 0) return [];

  // After sentence-ending punctuation (। or ?), reset context to fresh sentence starters
  if (/[।?]$/.test(cleanPrefix) || (!cleanPrefix && /[।?]$/.test(cleanPrev))) {
    cleanPrefix = "";
    cleanPrev = "";
  }

  // At the very start of an empty message (or new sentence), offer top everyday AAC starters
  if (!cleanPrefix && !cleanPrev) {
    const wordSet = new Set(words.map((w) => w.t));
    const starters = DEFAULT_STARTERS.filter((w) => wordSet.has(w));
    for (const w of words) {
      if (starters.length >= k) break;
      if (!starters.includes(w.t)) starters.push(w.t);
    }
    return starters.slice(0, k);
  }

  const candidates = words.filter((w) => w.t.startsWith(cleanPrefix));
  if (candidates.length === 0) return [];

  const score = (w) => {
    const bg = cleanPrev ? bigram[`${cleanPrev} ${w.t}`] || 0 : 0;
    // Attested bigram context outranks raw unigram noise; unigram frequency breaks ties.
    return bg > 0 ? 1_000_000 + bg * 10_000 + w.f : w.f;
  };

  return candidates
    .slice()
    .sort((a, b) => score(b) - score(a))
    .slice(0, k)
    .map((w) => w.t);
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
