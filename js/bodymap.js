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

export function getPainLevelLabel(levelId) {
  return LEVEL_MAP.get(levelId)?.label || "";
}

/**
 * Simple offline SVG body silhouette.
 * Patient RIGHT side = viewer LEFT (cx < 120); Patient LEFT side = viewer RIGHT (cx > 120).
 */
export function buildBodyMapSvgMarkup() {
  return `
<svg class="bodymap-svg" viewBox="0 0 240 310" role="img" aria-label="মানবদেহের ছবি — বাম পাশে আপনার ডান দিক, ডান পাশে আপনার বাম দিক">
  <text x="16" y="20" class="bm-side-label">আপনার ডান</text>
  <text x="224" y="20" text-anchor="end" class="bm-side-label">আপনার বাম</text>

  <!-- Head -->
  <circle class="bm-part" data-part="head" cx="120" cy="48" r="24" />
  <!-- Neck -->
  <rect class="bm-part" data-part="neck" x="108" y="72" width="24" height="18" rx="7" />
  <!-- Chest -->
  <rect class="bm-part" data-part="chest" x="80" y="92" width="80" height="44" rx="14" />
  <!-- Stomach -->
  <rect class="bm-part" data-part="stomach" x="84" y="138" width="72" height="36" rx="12" />
  <!-- Waist -->
  <rect class="bm-part" data-part="waist" x="86" y="176" width="68" height="22" rx="10" />
  <!-- Back badge (behind torso cue) -->
  <rect class="bm-part bm-back-chip" data-part="back" x="172" y="114" width="54" height="30" rx="10" />
  <text x="199" y="134" text-anchor="middle" class="bm-chip-label">পিঠ</text>

  <!-- Patient's RIGHT Arm (LEFT side of screen!) -->
  <rect class="bm-part" data-part="right_arm" x="42" y="96" width="32" height="92" rx="14" />
  <!-- Patient's LEFT Arm (RIGHT side of screen!) -->
  <rect class="bm-part" data-part="left_arm" x="166" y="96" width="32" height="92" rx="14" opacity="0.22" />
  <rect class="bm-part" data-part="left_arm" x="166" y="150" width="32" height="48" rx="14" />

  <!-- Patient's RIGHT Leg (LEFT side of screen!) -->
  <rect class="bm-part" data-part="right_leg" x="88" y="202" width="28" height="92" rx="12" />
  <!-- Patient's LEFT Leg (RIGHT side of screen!) -->
  <rect class="bm-part" data-part="left_leg" x="124" y="202" width="28" height="92" rx="12" />
</svg>`.trim();
}

/**
 * Clean non-overlapping arm layout variant used in browser DOM (keeps arms clearly separated from পিঠ chip).
 */
export function buildCleanBodyMapSvgMarkup() {
  return `
<svg class="bodymap-svg" viewBox="0 0 260 310" role="img" aria-label="মানবদেহের ছবি — বাঁ পাশে আপনার ডান দিক, ডান পাশে আপনার বাম দিক">
  <text x="12" y="20" class="bm-side-label">আপনার ডান</text>
  <text x="248" y="20" text-anchor="end" class="bm-side-label">আপনার বাম</text>

  <!-- Head & Neck -->
  <circle class="bm-part" data-part="head" cx="120" cy="48" r="24" />
  <rect class="bm-part" data-part="neck" x="108" y="74" width="24" height="16" rx="7" />

  <!-- Torso -->
  <rect class="bm-part" data-part="chest" x="82" y="93" width="76" height="42" rx="14" />
  <rect class="bm-part" data-part="stomach" x="86" y="138" width="68" height="35" rx="12" />
  <rect class="bm-part" data-part="waist" x="88" y="176" width="64" height="22" rx="10" />

  <!-- Back indicator pill on side (clear of left arm!) -->
  <g class="bm-back-group" data-part="back">
    <rect class="bm-part" data-part="back" x="200" y="114" width="50" height="32" rx="10" />
    <text x="225" y="135" text-anchor="middle" class="bm-chip-label">পিঠ</text>
  </g>

  <!-- Patient's RIGHT Arm (LEFT side of screen) -->
  <rect class="bm-part" data-part="right_arm" x="46" y="98" width="28" height="90" rx="13" />
  <!-- Patient's LEFT Arm (RIGHT side of screen) -->
  <rect class="bm-part" data-part="left_arm" x="166" y="98" width="28" height="90" rx="13" />

  <!-- Patient's RIGHT Leg (LEFT side of screen) -->
  <rect class="bm-part" data-part="right_leg" x="88" y="202" width="28" height="92" rx="12" />
  <!-- Patient's LEFT Leg (RIGHT side of screen) -->
  <rect class="bm-part" data-part="left_leg" x="124" y="202" width="28" height="92" rx="12" />
</svg>`.trim();
}

export function buildPainFaceSvg(levelId) {
  if (levelId === "mild") {
    return `<svg class="pain-face-svg" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="12.5" cy="14.5" r="1.8" fill="currentColor"/><circle cx="23.5" cy="14.5" r="1.8" fill="currentColor"/><path d="M12.5 22c1.6 2 3.5 3 5.5 3s3.9-1 5.5-3" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
  }
  if (levelId === "moderate") {
    return `<svg class="pain-face-svg" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="12.5" cy="14.5" r="1.8" fill="currentColor"/><circle cx="23.5" cy="14.5" r="1.8" fill="currentColor"/><line x1="12" y1="23" x2="24" y2="23" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
  }
  return `<svg class="pain-face-svg" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M10.5 13l4 2.5M25.5 13l-4 2.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12.5" cy="16" r="1.6" fill="currentColor"/><circle cx="23.5" cy="16" r="1.6" fill="currentColor"/><path d="M12 25c1.7-2.6 3.7-3.8 6-3.8s4.3 1.2 6 3.8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
}

export function highlightBodyPart(containerEl, partId = "") {
  if (!containerEl) return;
  containerEl.querySelectorAll(".bm-part").forEach((el) => {
    el.classList.toggle("is-lit", Boolean(partId && el.dataset.part === partId));
  });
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
