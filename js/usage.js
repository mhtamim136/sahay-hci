/**
 * Local Time-of-Day Usage Tracker for Sahay (Feature 4).
 *
 * Privacy guarantee:
 * - Stores ONLY phrase IDs and sanitized single-word counts inside `sahay_usage_v1`.
 * - NEVER stores raw sentences, timestamps of individual keystrokes, or typed history.
 * - Stays strictly on-device (no cloud sync).
 */

import { sanitizeWord } from "./personal_model.js";

export const USAGE_STORAGE_KEY = "sahay_usage_v1";
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const DECAY_FACTOR = 0.8;
export const MIN_ACTIVATION_COUNT = 3;
export const MAX_WORDS_PER_BUCKET = 200;
export const MAX_PHRASES_PER_BUCKET = 80;

export const TIME_BUCKETS = Object.freeze(["morning", "noon", "evening", "night"]);

export const TIME_BUCKET_LABELS_BN = Object.freeze({
  morning: "সকাল",
  noon: "দুপুর",
  evening: "সন্ধ্যা",
  night: "রাত",
});

/**
 * Bucket boundaries (local device clock):
 * - morning: 05:00 <= h < 11:00
 * - noon:    11:00 <= h < 16:00
 * - evening: 16:00 <= h < 20:00
 * - night:   20:00 <= h || h < 05:00
 */
export function getTimeBucket(date = new Date()) {
  const h = date instanceof Date ? date.getHours() : new Date(date).getHours();
  if (h >= 5 && h < 11) return "morning";
  if (h >= 11 && h < 16) return "noon";
  if (h >= 16 && h < 20) return "evening";
  return "night";
}

export function createEmptyUsageData(now = Date.now()) {
  const buckets = {};
  for (const b of TIME_BUCKETS) {
    buckets[b] = { words: {}, phrases: {} };
  }
  return { buckets, lastDecayAt: now };
}

function getSafeStorage() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Blocked storage
  }
  return null;
}

function pruneNumericMap(map, maxEntries) {
  const entries = Object.entries(map || {})
    .map(([k, v]) => [k, Number(v) || 0])
    .filter(([k, v]) => k && Number.isFinite(v) && v >= 0.05);
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, maxEntries));
}

export function sanitizeUsageData(raw, now = Date.now()) {
  const clean = createEmptyUsageData(now);
  if (!raw || typeof raw !== "object") return clean;
  clean.lastDecayAt = Number.isFinite(Number(raw.lastDecayAt)) && Number(raw.lastDecayAt) > 0
    ? Number(raw.lastDecayAt)
    : now;

  const srcBuckets = raw.buckets && typeof raw.buckets === "object" ? raw.buckets : {};
  for (const b of TIME_BUCKETS) {
    const sb = srcBuckets[b] || {};
    const words = {};
    if (sb.words && typeof sb.words === "object") {
      for (const [k, v] of Object.entries(sb.words)) {
        const w = sanitizeWord(k);
        const n = Number(v) || 0;
        if (w && n >= 0.05 && n <= 1_000_000) words[w] = (words[w] || 0) + n;
      }
    }
    const phrases = {};
    if (sb.phrases && typeof sb.phrases === "object") {
      for (const [k, v] of Object.entries(sb.phrases)) {
        const pid = typeof k === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(k) ? k : "";
        const n = Number(v) || 0;
        if (pid && n >= 0.05 && n <= 1_000_000) phrases[pid] = (phrases[pid] || 0) + n;
      }
    }
    clean.buckets[b] = {
      words: pruneNumericMap(words, MAX_WORDS_PER_BUCKET),
      phrases: pruneNumericMap(phrases, MAX_PHRASES_PER_BUCKET),
    };
  }
  return clean;
}

/**
 * Apply weekly exponential decay (× 0.8 per elapsed 7-day period).
 */
export function applyWeeklyDecayIfDue(data, now = Date.now()) {
  const clean = sanitizeUsageData(data, now);
  const elapsed = now - clean.lastDecayAt;
  if (elapsed < WEEK_MS) return clean;
  const weeks = Math.min(52, Math.floor(elapsed / WEEK_MS));
  const factor = Math.pow(DECAY_FACTOR, weeks);
  for (const b of TIME_BUCKETS) {
    const words = {};
    for (const [k, v] of Object.entries(clean.buckets[b].words)) {
      words[k] = Number((v * factor).toFixed(3));
    }
    const phrases = {};
    for (const [k, v] of Object.entries(clean.buckets[b].phrases)) {
      phrases[k] = Number((v * factor).toFixed(3));
    }
    clean.buckets[b] = {
      words: pruneNumericMap(words, MAX_WORDS_PER_BUCKET),
      phrases: pruneNumericMap(phrases, MAX_PHRASES_PER_BUCKET),
    };
  }
  clean.lastDecayAt += weeks * WEEK_MS;
  return clean;
}

export function loadUsageData(now = Date.now()) {
  const store = getSafeStorage();
  if (!store) return createEmptyUsageData(now);
  try {
    const raw = store.getItem(USAGE_STORAGE_KEY);
    if (!raw) return createEmptyUsageData(now);
    const parsed = applyWeeklyDecayIfDue(JSON.parse(raw), now);
    saveUsageData(parsed);
    return parsed;
  } catch {
    return createEmptyUsageData(now);
  }
}

export function saveUsageData(data) {
  const clean = sanitizeUsageData(data);
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(USAGE_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota
    }
  }
  return clean;
}

export function clearUsageData(now = Date.now()) {
  const store = getSafeStorage();
  if (store) {
    try {
      store.removeItem(USAGE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return createEmptyUsageData(now);
}

export function recordUsageWord(data, rawWord, date = new Date()) {
  const w = sanitizeWord(rawWord);
  if (!w) return data || createEmptyUsageData();
  const next = applyWeeklyDecayIfDue(data, date instanceof Date ? date.getTime() : Number(date));
  const b = getTimeBucket(date);
  next.buckets[b].words[w] = (next.buckets[b].words[w] || 0) + 1;
  next.buckets[b].words = pruneNumericMap(next.buckets[b].words, MAX_WORDS_PER_BUCKET);
  return saveUsageData(next);
}

export function recordUsagePhrase(data, phraseId, date = new Date()) {
  const pid = typeof phraseId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(phraseId) ? phraseId : "";
  if (!pid) return data || createEmptyUsageData();
  const next = applyWeeklyDecayIfDue(data, date instanceof Date ? date.getTime() : Number(date));
  const b = getTimeBucket(date);
  next.buckets[b].phrases[pid] = (next.buckets[b].phrases[pid] || 0) + 1;
  next.buckets[b].phrases = pruneNumericMap(next.buckets[b].phrases, MAX_PHRASES_PER_BUCKET);
  return saveUsageData(next);
}

function getBucketAndTotal(data, kind, key, bucket) {
  const keyName = kind === "phrase" ? "phrases" : "words";
  let total = 0;
  for (const b of TIME_BUCKETS) {
    total += Number(data?.buckets?.[b]?.[keyName]?.[key]) || 0;
  }
  const bucketCount = Number(data?.buckets?.[bucket]?.[keyName]?.[key]) || 0;
  return { bucketCount, total };
}

/**
 * Compute score = bucketCount * 3 + totalCount (requires >= 3 total uses before changing order).
 */
export function getTimeAwareTopWords(data, { date = new Date(), minTotal = MIN_ACTIVATION_COUNT, limit = 5 } = {}) {
  if (!data?.buckets) return [];
  const bucket = getTimeBucket(date);
  const allWords = new Set();
  for (const b of TIME_BUCKETS) {
    Object.keys(data.buckets[b]?.words || {}).forEach((w) => allWords.add(w));
  }
  const scored = [];
  for (const word of allWords) {
    const { bucketCount, total } = getBucketAndTotal(data, "word", word, bucket);
    if (total < minTotal) continue;
    scored.push({ word, score: bucketCount * 3 + total, total, bucketCount });
  }
  scored.sort((a, b) => b.score - a.score || b.bucketCount - a.bucketCount || b.total - a.total);
  return scored.slice(0, limit).map((x) => x.word);
}

/**
 * Return up to 4 phrases for the separate "এখন বেশি বলেন" row (only when total >= 3).
 * Never mutates category order or original phrase positions.
 */
export function getTimeAwareTopPhrases(
  data,
  categories = [],
  { date = new Date(), minTotal = MIN_ACTIVATION_COUNT, limit = 4 } = {}
) {
  if (!data?.buckets || !Array.isArray(categories)) return [];
  const bucket = getTimeBucket(date);
  const phraseMap = new Map();
  for (const cat of categories) {
    for (const p of cat.phrases || []) {
      phraseMap.set(p.id, p);
    }
  }
  const scored = [];
  for (const [id, phrase] of phraseMap.entries()) {
    const { bucketCount, total } = getBucketAndTotal(data, "phrase", id, bucket);
    if (total < minTotal) continue;
    scored.push({ phrase, score: bucketCount * 3 + total, total, bucketCount });
  }
  scored.sort((a, b) => b.score - a.score || b.bucketCount - a.bucketCount || b.total - a.total);
  return scored.slice(0, limit).map((x) => x.phrase);
}

export function getTotalUsageEvents(data) {
  if (!data?.buckets) return 0;
  let sum = 0;
  for (const b of TIME_BUCKETS) {
    for (const v of Object.values(data.buckets[b]?.words || {})) sum += Number(v) || 0;
    for (const v of Object.values(data.buckets[b]?.phrases || {})) sum += Number(v) || 0;
  }
  return Math.round(sum);
}
