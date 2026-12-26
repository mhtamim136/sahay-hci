/**
 * Vercel Serverless Function: /api/gemini (Bangla AAC next-word suggestions)
 *
 * Uses `.mjs` because this repository intentionally has no package.json.
 * - Reads GEMINI_API_KEY strictly from server-side process.env.
 * - Sends ONLY the last 3 sanitized Bangla words (never full sentences/notes).
 * - Uses gemini-2.5-flash-lite with thinkingBudget: 0 for minimum latency & cost.
 * - Fails safely (never blocks patient scanning).
 */

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const MAX_WORDS = 4;
const MAX_WORD_LEN = 32;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 20;
const UPSTREAM_TIMEOUT_MS = 5000;

const RE_EDGE_PUNCT = /^[।?,.;:!'"()[\]{}—–\-…]+|[।?,.;:!'"()[\]{}—–\-…]+$/g;
const RE_BN_WORD = /^[\u0980-\u09FF]+$/;
const RE_BN_TOKEN = /^[\u0980-\u09FF]+(?:\s+[\u0980-\u09FF]+)?$/;

const ipBuckets = new Map();

export function sanitizeLastWords(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const raw of input.slice(-MAX_WORDS)) {
    if (typeof raw !== "string") continue;
    // Reject any embedded whitespace or control characters (prevents smuggling multi-word text)
    if (/[\s\u0000-\u001F\u007F]/.test(raw.trim())) continue;
    const clean = raw
      .normalize("NFC")
      .trim()
      .replace(RE_EDGE_PUNCT, "")
      .trim();
    if (!clean || clean.length > MAX_WORD_LEN || !RE_BN_WORD.test(clean)) continue;
    out.push(clean);
  }
  return out;
}

export function buildGeminiPrompt(lastWords) {
  const ctx = lastWords.join(" ");
  return (
    "তুমি একজন বাংলা AAC সহায়ক কিবোর্ডের পরবর্তী শব্দ পরামর্শদাতা (একজন প্যারালাইজড রোগীর জন্য)। " +
    `সর্বশেষ শব্দগুলো: "${ctx}"। ` +
    "এর ঠিক পরে সবচেয়ে স্বাভাবিক ও দৈনন্দিন প্রয়োজনীয় ৫টি একক বাংলা শব্দ JSON array হিসেবে দাও। " +
    'উদাহরণ: ["খাবো","দিন","লাগছে","আসুন","চাই"]। শুধু JSON array দেবে, কোনো ব্যাখ্যা নয়।'
  );
}

export function parseGeminiSuggestions(rawText, excludeWords = []) {
  if (typeof rawText !== "string" || !rawText.trim()) return [];
  let parsed = null;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    const m = rawText.match(/\[[\s\S]*\]/);
    if (!m) return [];
    try {
      parsed = JSON.parse(m[0]);
    } catch {
      return [];
    }
  }
  const arr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.suggestions)
      ? parsed.suggestions
      : [];
  const banned = new Set(excludeWords.map((w) => w.normalize("NFC")));
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const clean = item
      .normalize("NFC")
      .replace(RE_EDGE_PUNCT, "")
      .trim();
    if (!clean || clean.length > 24 || !RE_BN_TOKEN.test(clean)) continue;
    if (seen.has(clean) || banned.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 5) break;
  }
  return out;
}

function checkRateLimit(ip, now = Date.now()) {
  const bucket = (ipBuckets.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (bucket.length >= RATE_LIMIT_MAX_REQ) {
    ipBuckets.set(ip, bucket);
    return false;
  }
  bucket.push(now);
  ipBuckets.set(ip, bucket);
  if (ipBuckets.size > 500) {
    for (const [k, list] of ipBuckets.entries()) {
      if (!list.length || now - list[list.length - 1] > RATE_LIMIT_WINDOW_MS) {
        ipBuckets.delete(k);
      }
    }
  }
  return true;
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, suggestions: [], reason: "method_not_allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJson(res, 200, { ok: false, suggestions: [], reason: "not_configured" });
  }

  const fwd = req.headers?.["x-forwarded-for"];
  const ip = (Array.isArray(fwd) ? fwd[0] : String(fwd || "unknown")).split(",")[0].trim();
  if (!checkRateLimit(ip)) {
    return sendJson(res, 429, { ok: false, suggestions: [], reason: "rate_limited" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = null;
    }
  }
  const lastWords = sanitizeLastWords(body?.lastWords);
  if (lastWords.length === 0) {
    return sendJson(res, 200, { ok: false, suggestions: [], reason: "empty_context" });
  }

  const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildGeminiPrompt(lastWords) }] }],
        generationConfig: {
          maxOutputTokens: 200,
          responseMimeType: "application/json",
          responseSchema: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          thinkingConfig: { thinkingLevel: "minimal" },
        },
      }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!upstream.ok) {
      return sendJson(res, 200, { ok: false, suggestions: [], reason: `upstream_${upstream.status}` });
    }

    const data = await upstream.json();
    const rawText =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => (typeof p?.text === "string" ? p.text : ""))
        .join("") || "";
    const suggestions = parseGeminiSuggestions(rawText, [lastWords[lastWords.length - 1]]);

    return sendJson(res, 200, {
      ok: suggestions.length > 0,
      suggestions,
      model,
    });
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return sendJson(res, 200, {
      ok: false,
      suggestions: [],
      reason: isTimeout ? "timeout" : "network_error",
    });
  }
}
