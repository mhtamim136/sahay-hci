/**
 * Offline inline SVG Body Map & Local Pain Log (Feature 3).
 *
 * Orientation rule:
 * - Front-facing figure as the patient looks at a mirror/companion across from them:
 *   Patient's RIGHT arm/leg sits on the LEFT side of the screen ("আপনার ডান").
 *   Patient's LEFT arm/leg sits on the RIGHT side of the screen ("আপনার বাম").
 * - Never provides medical diagnosis or medication advice.
 * - Stores ONLY { id, ts, part, level } locally (max 200 entries).
 */

export const PAIN_LOG_STORAGE_KEY = "sahay_pain_log_v1";
export const MAX_PAIN_LOG_ENTRIES = 200;

export const BODY_PARTS = Object.freeze([
  { id: "head", label: "মাথা", locative: "মাথায়" },
  { id: "neck", label: "গলা", locative: "গলায়" },
  { id: "chest", label: "বুক", locative: "বুকে" },
  { id: "stomach", label: "পেট", locative: "পেটে" },
  { id: "back", label: "পিঠ", locative: "পিঠে" },
  { id: "waist", label: "কোমর", locative: "কোমরে" },
  { id: "right_arm", label: "ডান হাত", locative: "ডান হাতে" },
  { id: "left_arm", label: "বাম হাত", locative: "বাম হাতে" },
  { id: "right_leg", label: "ডান পা", locative: "ডান পায়ে" },
  { id: "left_leg", label: "বাম পা", locative: "বাম পায়ে" },
]);

export const PAIN_LEVELS = Object.freeze([
  { id: "mild", label: "অল্প", face: "mild" },
  { id: "moderate", label: "মাঝারি", face: "moderate" },
  { id: "severe", label: "খুব বেশি", face: "severe" },
]);

const PART_MAP = new Map(BODY_PARTS.map((p) => [p.id, p]));
const LEVEL_MAP = new Map(PAIN_LEVELS.map((l) => [l.id, l]));

export function formatPainSentence(partId, levelId) {
  const part = PART_MAP.get(partId);
  const level = LEVEL_MAP.get(levelId);
  if (part && level) return `আমার ${part.locative} ${level.label} ব্যথা করছে`;
  if (part) return `আমার ${part.locative} ব্যথা করছে`;
  return "আমার ব্যথা করছে";
}

export function getPainPartLabel(partId) {
  return PART_MAP.get(partId)?.label || "";
}

export function getPainPartLocative(partId) {
  return PART_MAP.get(partId)?.locative || "";
}

export function getPainLevelLabel(levelId) {
  return LEVEL_MAP.get(levelId)?.label || "";
}

/**
 * Connected full-height Front & Back inline SVG silhouettes (offline, no floating পিঠ pill!).
 * - Front figure: patient RIGHT = screen LEFT ("আপনার ডান"), patient LEFT = screen RIGHT ("আপনার বাম").
 * - Back figure: patient LEFT = screen LEFT, patient RIGHT = screen RIGHT; holds `back` & `waist`.
 */
export function buildCleanBodyMapSvgMarkup() {
  return `
<div class="bm-dual-wrap">
  <figure class="bm-figure">
    <svg class="bodymap-svg" viewBox="-6 0 232 444" role="img" aria-label="শরীরের সামনের দিক — বাঁ পাশে আপনার ডান, ডান পাশে আপনার বাম">
      <circle class="bm-part" data-part="head" cx="110" cy="42" r="34" />
      <path class="bm-part" data-part="neck" d="M96 72h28v24H96z" />
      <!-- Patient RIGHT arm (screen LEFT) -->
      <path class="bm-part" data-part="right_arm" d="M66 100q-24 4-28 34l-16 112q-2 16 11 18t17-13l18-95z" />
      <!-- Patient LEFT arm (screen RIGHT) -->
      <path class="bm-part" data-part="left_arm" d="M154 100q24 4 28 34l16 112q2 16-11 18t-17-13l-18-95z" />
      <!-- Front Torso: Chest & Stomach -->
      <path class="bm-part" data-part="chest" d="M84 94h52q20 4 20 26l-5 56H69l-5-56q0-22 20-26z" />
      <path class="bm-part" data-part="stomach" d="M69 176h82l3 84H66z" />
      <!-- Patient RIGHT leg (screen LEFT) -->
      <path class="bm-part" data-part="right_leg" d="M66 260h43l-5 160q0 14-14 14t-15-14z" />
      <!-- Patient LEFT leg (screen RIGHT) -->
      <path class="bm-part" data-part="left_leg" d="M111 260h43l-9 160q-1 14-15 14t-14-14z" />
    </svg>
    <figcaption class="bm-caption">সামনে</figcaption>
    <div class="bm-lr-labels"><span>আপনার ডান</span><span>আপনার বাম</span></div>
  </figure>

  <figure class="bm-figure">
    <svg class="bodymap-svg" viewBox="-6 0 232 444" role="img" aria-label="শরীরের পেছনের দিক — পিঠ ও কোমর">
      <circle class="bm-part" data-part="head" cx="110" cy="42" r="34" />
      <path class="bm-part" data-part="neck" d="M96 72h28v24H96z" />
      <!-- Back view: patient LEFT is on screen LEFT, patient RIGHT is on screen RIGHT -->
      <path class="bm-part" data-part="left_arm" d="M66 100q-24 4-28 34l-16 112q-2 16 11 18t17-13l18-95z" />
      <path class="bm-part" data-part="right_arm" d="M154 100q24 4 28 34l16 112q2 16-11 18t-17-13l-18-95z" />
      <!-- Back Torso: Upper Back & Waist -->
      <path class="bm-part" data-part="back" d="M84 94h52q20 4 20 26l-8 96H72l-8-96q0-22 20-26z" />
      <path class="bm-part" data-part="waist" d="M72 216h76l6 44H66z" />
      <path class="bm-part" data-part="left_leg" d="M66 260h43l-5 160q0 14-14 14t-15-14z" />
      <path class="bm-part" data-part="right_leg" d="M111 260h43l-9 160q-1 14-15 14t-14-14z" />
    </svg>
    <figcaption class="bm-caption">পেছন</figcaption>
    <div class="bm-lr-labels" aria-hidden="true"></div>
  </figure>
</div>`.trim();
}

export function buildBodyMapSvgMarkup() {
  return buildCleanBodyMapSvgMarkup();
}

export function buildPainFaceSvg(levelId) {
  if (levelId === "mild") {
    return `<svg class="pain-face-svg" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="20" cy="20" r="17"/><path d="M14 17v.6M26 17v.6M14 27h12"/></svg>`;
  }
  if (levelId === "moderate") {
    return `<svg class="pain-face-svg" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="20" cy="20" r="17"/><path d="M14 17v.6M26 17v.6M14 28q6-4.5 12 0"/></svg>`;
  }
  return `<svg class="pain-face-svg" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="20" cy="20" r="17"/><path d="M11 13l6 2.2M29 13l-6 2.2M14 17v.6M26 17v.6M13 30q7-9 14 0"/></svg>`;
}

/**
 * Highlight one or multiple body parts simultaneously (supports row scan AND cell scan!).
 */
export function highlightBodyParts(containerEl, partIds = []) {
  if (!containerEl) return;
  const set = new Set(Array.isArray(partIds) ? partIds.filter(Boolean) : partIds ? [partIds] : []);
  containerEl.querySelectorAll(".bm-part").forEach((el) => {
    el.classList.toggle("is-lit", set.has(el.dataset.part));
  });
}

export function highlightBodyPart(containerEl, partId = "") {
  highlightBodyParts(containerEl, partId ? [partId] : []);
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

export function sanitizePainLog(raw) {
  if (!Array.isArray(raw)) return [];
  const validParts = new Set([...PART_MAP.keys(), "breathing"]);
  const validLevels = new Set([...LEVEL_MAP.keys(), "urgent"]);
  return raw
    .filter((e) => e && validParts.has(e.part) && Number.isFinite(Number(e.ts)))
    .map((e) => ({
      id: typeof e.id === "string" ? e.id : `p_${e.ts}`,
      ts: Number(e.ts),
      part: e.part,
      level: validLevels.has(e.level) ? e.level : "mild",
    }))
    .slice(-MAX_PAIN_LOG_ENTRIES);
}

export function loadPainLog() {
  const store = getSafeStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(PAIN_LOG_STORAGE_KEY);
    return raw ? sanitizePainLog(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function appendPainLogEntry(existing, { part, level, ts = Date.now() }) {
  const next = sanitizePainLog([
    ...(Array.isArray(existing) ? existing : []),
    { id: `p_${ts}_${Math.random().toString(36).slice(2, 6)}`, ts, part, level },
  ]);
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(PAIN_LOG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota
    }
  }
  return next;
}

export function clearPainLog() {
  const store = getSafeStorage();
  if (store) {
    try {
      store.removeItem(PAIN_LOG_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return [];
}
