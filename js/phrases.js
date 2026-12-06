/**
 * Phrase Board data loader and caregiver editor persistence (Section 6.1 & 6.4).
 */

import { normalizeBangla } from "./bangla.js";

export const PHRASES_STORAGE_KEY = "sahay_phrases_v1";

function getSafeStorage() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage restriction
  }
  return null;
}

export function sanitizeCategories(rawCats) {
  if (!Array.isArray(rawCats)) return [];
  return rawCats
    .filter((c) => c && typeof c.id === "string" && typeof c.label === "string")
    .map((c) => ({
      id: c.id,
      label: normalizeBangla(c.label),
      phrases: Array.isArray(c.phrases)
        ? c.phrases
            .filter((p) => p && typeof p.text === "string" && p.text.trim().length > 0)
            .map((p, idx) => ({
              id: typeof p.id === "string" ? p.id : `${c.id}_${idx + 1}`,
              text: normalizeBangla(p.text.trim()),
              audio: typeof p.audio === "string" ? p.audio : "",
            }))
        : [],
    }));
}

export async function loadPhrases({
  url = "./data/phrases.json",
  fetcher = (...args) => fetch(...args),
} = {}) {
  const store = getSafeStorage();
  if (store) {
    try {
      const saved = store.getItem(PHRASES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const clean = sanitizeCategories(parsed.categories || parsed);
        if (clean.length > 0) return clean;
      }
    } catch {
      // Fall back to default JSON
    }
  }

  const res = await fetcher(url);
  if (!res.ok) throw new Error(`Phrases load failed: ${res.status}`);
  const data = await res.json();
  return sanitizeCategories(data.categories || []);
}

export function savePhrases(categories) {
  const clean = sanitizeCategories(categories);
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(PHRASES_STORAGE_KEY, JSON.stringify({ categories: clean }));
    } catch {
      // Ignore quota errors
    }
  }
  return clean;
}

export async function resetDefaultPhrases({
  url = "./data/phrases.json",
  fetcher = (...args) => fetch(...args),
} = {}) {
  const store = getSafeStorage();
  if (store) {
    try {
      store.removeItem(PHRASES_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`Phrases reset failed: ${res.status}`);
  const data = await res.json();
  return sanitizeCategories(data.categories || []);
}

export function addPhraseToCategory(categories, categoryId, text) {
  const cleanText = normalizeBangla(String(text || "").trim());
  if (!cleanText) return categories;
  return categories.map((cat) => {
    if (cat.id !== categoryId) return cat;
    const nextPhrase = {
      id: `${categoryId}_${Date.now()}`,
      text: cleanText,
      audio: "",
    };
    return { ...cat, phrases: [...cat.phrases, nextPhrase] };
  });
}

export function updatePhraseInCategory(categories, categoryId, phraseId, newText) {
  const cleanText = normalizeBangla(String(newText || "").trim());
  if (!cleanText) return categories;
  return categories.map((cat) => {
    if (cat.id !== categoryId) return cat;
    return {
      ...cat,
      phrases: cat.phrases.map((p) => (p.id === phraseId ? { ...p, text: cleanText } : p)),
    };
  });
}

export function deletePhraseFromCategory(categories, categoryId, phraseId) {
  return categories.map((cat) => {
    if (cat.id !== categoryId) return cat;
    return {
      ...cat,
      phrases: cat.phrases.filter((p) => p.id !== phraseId),
    };
  });
}
