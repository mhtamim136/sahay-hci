/**
 * Privacy-first per-user Bangla n-gram training model (words + bigram sequences).
 *
 * Privacy rule: NEVER stores raw sentences or full typed history.
 * Only sanitized single-word counts and prevWord -> nextWord pair counts are kept,
 * capped to keep localStorage and Firestore documents tiny (< 50 KB).
 */

import { normalizeBangla } from "./bangla.js";

export const NGRAM_STORAGE_KEY = "sahay_ngrams_v1";
export const NGRAM_DELTA_KEY = "sahay_ngrams_delta_v1";
export const MAX_PERSONAL_WORDS = 500;
export const MAX_PERSONAL_BIGRAMS = 1200;
export const BIGRAM_SEP = "→";

const RE_EDGE_PUNCT = /^[।?,.;:!'"()[\]{}—–\-…]+|[।?,.;:!'"()[\]{}—–\-…]+$/g;
const RE_VALID_BN_WORD = /^[\u0980-\u09FF]+$/;

function getSafeStorage() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Storage unavailable (sandbox / Node)
  }
  return null;
}

export function createEmptyModel() {
  return { words: {}, bigrams: {}, updatedAt: 0 };
}

/**
 * Normalize and validate a single word token before storing in counts.
 * Rejects empty strings, punctuation-only tokens, spaces, or non-Bangla/overlong junk.
 */
export function sanitizeWord(raw) {
  const clean = normalizeBangla(raw || "")
    .trim()
    .replace(RE_EDGE_PUNCT, "")
    .trim();
  if (!clean || clean.length > 40 || /\s/.test(clean)) return "";
  if (!RE_VALID_BN_WORD.test(clean)) return "";
  return clean;
}

export function makeBigramKey(prevWord, nextWord) {
  const p = sanitizeWord(prevWord);
  const n = sanitizeWord(nextWord);
  if (!p || !n) return "";
  return `${p}${BIGRAM_SEP}${n}`;
}

export function splitBigramKey(key) {
  if (typeof key !== "string") return ["", ""];
  const idx = key.indexOf(BIGRAM_SEP);
  if (idx === -1) return ["", ""];
  return [sanitizeWord(key.slice(0, idx)), sanitizeWord(key.slice(idx + BIGRAM_SEP.length))];
}

function pruneMap(obj, maxEntries) {
  const entries = Object.entries(obj || {})
    .map(([k, v]) => [k, Math.floor(Number(v) || 0)])
    .filter(([k, v]) => k && v >= 1);
  if (entries.length <= maxEntries) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, maxEntries));
}

export function sanitizeNgramModel(raw) {
  const out = createEmptyModel();
  if (!raw || typeof raw !== "object") return out;

  const words = {};
  if (raw.words && typeof raw.words === "object") {
    for (const [k, v] of Object.entries(raw.words)) {
      const clean = sanitizeWord(k);
      const count = Math.floor(Number(v) || 0);
      if (clean && count >= 1 && count <= 1_000_000) {
        words[clean] = (words[clean] || 0) + count;
      }
    }
  }

  const bigrams = {};
  if (raw.bigrams && typeof raw.bigrams === "object") {
    for (const [k, v] of Object.entries(raw.bigrams)) {
      const [p, n] = splitBigramKey(k);
      const count = Math.floor(Number(v) || 0);
      if (p && n && count >= 1 && count <= 1_000_000) {
        const key = `${p}${BIGRAM_SEP}${n}`;
        bigrams[key] = (bigrams[key] || 0) + count;
      }
    }
  }

  out.words = pruneMap(words, MAX_PERSONAL_WORDS);
  out.bigrams = pruneMap(bigrams, MAX_PERSONAL_BIGRAMS);
  out.updatedAt = Math.max(0, Number(raw.updatedAt) || 0);
  return out;
}

export function hasAnyTrainingData(model) {
  if (!model) return false;
  return (
    Object.keys(model.words || {}).length > 0 ||
    Object.keys(model.bigrams || {}).length > 0
  );
}

/**
 * Record one completed word (and optional prevWord -> nextWord sequence pair).
 * Returns the incremental delta added so cloud sync never double-counts across devices.
 */
export function recordWordSequence(model, rawPrevWord, rawNextWord) {
  const next = sanitizeWord(rawNextWord);
  if (!next) return { changed: false, model: model || createEmptyModel(), delta: null };

  const prev = sanitizeWord(rawPrevWord);
  const words = { ...(model?.words || {}) };
  const bigrams = { ...(model?.bigrams || {}) };

  words[next] = (words[next] || 0) + 1;
  const delta = { words: { [next]: 1 }, bigrams: {} };

  if (prev && prev !== next) {
    const bgKey = `${prev}${BIGRAM_SEP}${next}`;
    bigrams[bgKey] = (bigrams[bgKey] || 0) + 1;
    delta.bigrams[bgKey] = 1;
  }

  return {
    changed: true,
    model: {
      words: pruneMap(words, MAX_PERSONAL_WORDS),
      bigrams: pruneMap(bigrams, MAX_PERSONAL_BIGRAMS),
      updatedAt: Date.now(),
    },
    delta,
  };
}

/**
 * Merge two n-gram models.
 * - mode = "max": safe for initial login merge (never double-counts across devices).
 * - mode = "add": safe for flushing pending local deltas onto latest remote snapshot.
 */
export function mergeNgramModels(base, incoming, mode = "max") {
  const a = sanitizeNgramModel(base);
  const b = sanitizeNgramModel(incoming);
  const words = { ...a.words };
  const bigrams = { ...a.bigrams };

  for (const [k, v] of Object.entries(b.words)) {
    words[k] = mode === "add" ? (words[k] || 0) + v : Math.max(words[k] || 0, v);
  }
  for (const [k, v] of Object.entries(b.bigrams)) {
    bigrams[k] = mode === "add" ? (bigrams[k] || 0) + v : Math.max(bigrams[k] || 0, v);
  }

  return {
    words: pruneMap(words, MAX_PERSONAL_WORDS),
    bigrams: pruneMap(bigrams, MAX_PERSONAL_BIGRAMS),
    updatedAt: Math.max(a.updatedAt, b.updatedAt, Date.now()),
  };
}

export function loadPersonalModel() {
  const store = getSafeStorage();
  if (!store) return createEmptyModel();
  try {
    const raw = store.getItem(NGRAM_STORAGE_KEY);
    if (!raw) return createEmptyModel();
    return sanitizeNgramModel(JSON.parse(raw));
  } catch {
    return createEmptyModel();
  }
}

export function savePersonalModel(model) {
  const clean = sanitizeNgramModel(model);
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(NGRAM_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota errors gracefully
    }
  }
  return clean;
}

export function loadPendingDelta() {
  const store = getSafeStorage();
  if (!store) return createEmptyModel();
  try {
    const raw = store.getItem(NGRAM_DELTA_KEY);
    if (!raw) return createEmptyModel();
    return sanitizeNgramModel(JSON.parse(raw));
  } catch {
    return createEmptyModel();
  }
}

export function savePendingDelta(delta) {
  const clean = sanitizeNgramModel(delta);
  const store = getSafeStorage();
  if (store) {
    try {
      if (!hasAnyTrainingData(clean)) {
        store.removeItem(NGRAM_DELTA_KEY);
      } else {
        store.setItem(NGRAM_DELTA_KEY, JSON.stringify(clean));
      }
    } catch {
      // Ignore quota errors
    }
  }
  return clean;
}

/**
 * Convert personal bigram counts into a lookup object using space keys ("prev next")
 * so tests and predictors stay easy to inspect.
 */
export function getPersonalBigramCount(personal, prevWord, nextWord) {
  if (!personal?.bigrams || !prevWord || !nextWord) return 0;
  const key = `${prevWord}${BIGRAM_SEP}${nextWord}`;
  return Number(personal.bigrams[key]) || 0;
}
