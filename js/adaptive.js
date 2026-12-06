/**
 * Adaptive scan speed engine (Section 6.8).
 *
 * Rules:
 * - Dwell bounds: MIN = 500 ms, MAX = 3000 ms.
 * - OFF by default until a fixed-speed baseline has been measured for the user.
 * - Evaluated after every 10 typing selections (char, space, suggestion).
 * - Error count: any selection in the window later corrected (Backspace / Undo)
 *   at ANY time, with NO time window.
 * - Position & dwell fairness: when grid (r, c) metadata is present, compares
 *   position-normalized timing ratio against the user's baseline ratio so users
 *   aren't penalized for choosing bottom-right keys or locked into a runaway loop
 *   as dwell shrinks. Falls back cleanly to raw medSelMs <= baseSelMs when only
 *   raw durations are passed.
 */

export const ADAPTIVE_MIN_DWELL = 500;
export const ADAPTIVE_MAX_DWELL = 3000;
export const ADAPTIVE_WINDOW_SIZE = 10;

export function median(nums) {
  if (!Array.isArray(nums) || nums.length === 0) return 0;
  const sorted = nums.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Expected KLM-style cycle duration (ms) for a key at scan index (r, c)
 * under dwell D, including 0.5*D first-cell allowance + ~500ms press overhead.
 */
export function expectedSelectionMs(r = 1, c = 0, dwell = 1000) {
  const rowSteps = Math.max(0, Number(r) || 0) + 1;
  const colSteps = Math.max(0, Number(c) || 0) + 1;
  return rowSteps * dwell + colSteps * dwell + 0.5 * dwell + 500;
}

/**
 * Compute baseline summary from a fixed-speed calibration window (>= 10 selections).
 */
export function computeBaseline(selections, fixedDwellMs) {
  const valid = (selections || []).filter((s) => Number(s.durationMs) > 0);
  if (valid.length === 0) return null;
  const medSelMs = median(valid.map((s) => s.durationMs));
  const ratios = valid.map((s) => {
    const exp = expectedSelectionMs(s.row, s.col, s.dwellMs || fixedDwellMs);
    return s.durationMs / exp;
  });
  const sortedRatios = ratios.slice().sort((a, b) => a - b);
  const mid = Math.floor(sortedRatios.length / 2);
  const medRatio =
    sortedRatios.length % 2 === 1
      ? sortedRatios[mid]
      : (sortedRatios[mid - 1] + sortedRatios[mid]) / 2;

  return {
    baseSelMs: medSelMs,
    baseRatio: Number(medRatio.toFixed(3)),
    baseDwellMs: fixedDwellMs,
    errors: valid.filter((s) => s.undone).length,
    sampleCount: valid.length,
  };
}

/**
 * Core Section 6.8 dwell update rule.
 * Accepts both the simple signature (dwell, last10, medSelMs, baseSelMs)
 * and optional normalized baseline/window ratios (baseRatio, medRatio, baseDwellMs).
 */
export function nextDwell(
  dwell,
  last10,
  medSelMs,
  baseSelMs,
  { baseRatio = null, medRatio = null, baseDwellMs = null } = {}
) {
  if (!Array.isArray(last10) || last10.length < ADAPTIVE_WINDOW_SIZE) {
    return dwell;
  }

  const errors = last10.filter((s) => s.undone).length;

  // Safety brake: >= 3 corrections in 10 selections -> slow down by 15%
  if (errors >= 3) {
    return Math.min(ADAPTIVE_MAX_DWELL, Math.round(dwell * 1.15));
  }

  // Speed up only if corrections are rare (<= 1) AND speed isn't degrading
  if (errors <= 1) {
    let speedNotWorse = false;
    if (baseRatio != null && medRatio != null) {
      // Dwell- & position-normalized comparison: prevents runaway acceleration
      // when dwell drops below baseline and avoids row/col confounding
      speedNotWorse = medRatio <= baseRatio * 1.05;
    } else if (baseDwellMs != null && baseDwellMs > 0 && baseSelMs > 0) {
      const scaledBase = baseSelMs * (dwell / baseDwellMs);
      speedNotWorse = medSelMs <= scaledBase;
    } else if (baseSelMs > 0) {
      speedNotWorse = medSelMs <= baseSelMs;
    }

    if (speedNotWorse) {
      return Math.max(ADAPTIVE_MIN_DWELL, Math.round(dwell * 0.9));
    }
  }

  return dwell;
}

/**
 * Stateful tracker connecting Editor undo/backspace events + Scanner selections.
 */
export class AdaptiveController {
  constructor({
    enabled = false,
    baseline = null, // { baseSelMs, baseRatio, baseDwellMs }
    windowSize = ADAPTIVE_WINDOW_SIZE,
    onDwellChange = null,
    onBaselineReady = null,
  } = {}) {
    this.enabled = Boolean(enabled && baseline && baseline.baseSelMs > 0);
    this.baseline = baseline;
    this.windowSize = windowSize;
    this.onDwellChange = onDwellChange;
    this.onBaselineReady = onBaselineReady;

    this.calibrating = false;
    this.calibrationSamples = [];
    this.allSelections = new Map(); // selectionId -> record (no time window on undone!)
    this.activeWindow = [];
  }

  setEnabled(flag) {
    if (flag && (!this.baseline || !this.baseline.baseSelMs)) {
      this.enabled = false;
      return false;
    }
    this.enabled = Boolean(flag);
    this.activeWindow = [];
    return this.enabled;
  }

  startCalibration() {
    this.enabled = false;
    this.calibrating = true;
    this.calibrationSamples = [];
  }

  cancelCalibration() {
    this.calibrating = false;
    this.calibrationSamples = [];
  }

  recordSelection({ selectionId, durationMs, row, col, dwellMs, kind }) {
    // Only typing selections (char, space, suggestion) measure typing speed/errors
    if (!["char", "space", "suggestion"].includes(kind)) {
      return null;
    }
    const rec = {
      selectionId,
      durationMs: Math.max(100, Number(durationMs) || dwellMs * 2),
      row: Number(row) || 0,
      col: Number(col) || 0,
      dwellMs: Number(dwellMs) || 1000,
      undone: false,
    };
    if (selectionId != null) {
      this.allSelections.set(selectionId, rec);
    }

    if (this.calibrating) {
      this.calibrationSamples.push(rec);
      if (this.calibrationSamples.length >= this.windowSize) {
        this.baseline = computeBaseline(this.calibrationSamples, rec.dwellMs);
        this.calibrating = false;
        if (typeof this.onBaselineReady === "function") {
          this.onBaselineReady(this.baseline);
        }
        return { event: "baseline_ready", baseline: this.baseline };
      }
      return {
        event: "calibration_progress",
        count: this.calibrationSamples.length,
        total: this.windowSize,
      };
    }

    if (!this.enabled || !this.baseline) {
      return null;
    }

    this.activeWindow.push(rec);
    if (this.activeWindow.length >= this.windowSize) {
      const windowSlice = this.activeWindow.slice(-this.windowSize);
      this.activeWindow = [];
      const medSelMs = median(windowSlice.map((s) => s.durationMs));
      const ratios = windowSlice
        .map((s) => s.durationMs / expectedSelectionMs(s.row, s.col, s.dwellMs))
        .sort((a, b) => a - b);
      const mid = Math.floor(ratios.length / 2);
      const medRatio =
        ratios.length % 2 === 1 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;

      const updated = nextDwell(
        rec.dwellMs,
        windowSlice,
        medSelMs,
        this.baseline.baseSelMs,
        {
          baseRatio: this.baseline.baseRatio,
          medRatio,
          baseDwellMs: this.baseline.baseDwellMs,
        }
      );

      if (updated !== rec.dwellMs && typeof this.onDwellChange === "function") {
        this.onDwellChange(updated, rec.dwellMs, {
          errors: windowSlice.filter((s) => s.undone).length,
          medSelMs,
          medRatio: Number(medRatio.toFixed(3)),
        });
      }
      return {
        event: "evaluated",
        oldDwell: rec.dwellMs,
        newDwell: updated,
        errors: windowSlice.filter((s) => s.undone).length,
        medSelMs,
      };
    }

    return null;
  }

  /**
   * Mark selection(s) undone at ANY time (no time window).
   */
  markUndone(selectionIds) {
    for (const id of selectionIds || []) {
      const rec = this.allSelections.get(id);
      if (rec) rec.undone = true;
    }
  }
}
