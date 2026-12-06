/**
 * Single-switch row-column scanning engine (Section 6.5).
 *
 * Refinements over Section 6.5 draft:
 * 1. Explicit showAsleep() visual state after 3 idle passes (never disappears silently).
 * 2. Brief post-selection settle pause (settleMs = 350ms) so the user sees the green
 *    confirmation flash and refreshed suggestions before Row 0 begins advancing.
 * 3. Selection cycle timing & unique selectionId passed to onSelect for logging/adaptive speed.
 * 4. Injectable timer & clock API for fast, deterministic unit tests.
 */

export class Scanner {
  constructor({
    rows = [],
    ui,
    onSelect,
    onBeforeStart = null,
    dwell = 1000,
    settleMs = 350,
    logger = null,
    clock = () => Date.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
  }) {
    this.rows = rows;
    this.pendingRows = null;
    this.ui = ui;
    this.onSelect = onSelect;
    this.onBeforeStart = onBeforeStart;
    this.dwell = dwell;
    this.settleMs = settleMs;
    this.logger = logger;
    this.clock = clock;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;

    this.state = "ROW"; // "ROW" | "COL"
    this.r = -1;
    this.c = -1;
    this.idleLoops = 0;
    this.timer = null;
    this.settleTimer = null;
    this.asleep = false;
    this.paused = false;
    this.settling = false;
    this.destroyed = false;

    this.cycleStartedAt = null;
    this.stepShownAt = null;
    this.nextSelectionId = 1;
  }

  setDwell(ms) {
    const clamped = Math.min(3000, Math.max(500, Number(ms) || 1000));
    this.dwell = clamped;
  }

  /**
   * Lock rows for the current scan cycle; pending snapshot applies at the NEXT cycle.
   */
  setRows(rows) {
    this.pendingRows = rows;
  }

  applyPending() {
    if (this.pendingRows) {
      this.rows = this.pendingRows;
      this.pendingRows = null;
    }
  }

  start() {
    if (this.destroyed) return;
    this._clearTimers();
    if (typeof this.onBeforeStart === "function") {
      this.onBeforeStart();
    }
    this.applyPending();
    this.asleep = false;
    this.paused = false;
    this.settling = false;
    this.state = "ROW";
    this.r = -1;
    this.c = -1;
    this.idleLoops = 0;
    this.cycleStartedAt = this.clock();
    this.step();
  }

  step() {
    if (this.destroyed || this.paused || this.settling) return;

    if (!Array.isArray(this.rows) || this.rows.length === 0) {
      return this.sleep("empty_layout");
    }

    if (this.state === "ROW") {
      let guard = 0;
      do {
        this.r = (this.r + 1) % this.rows.length;
        if (this.r === 0 && this.idleLoops++ >= 3) {
          this.logger?.log("scan_timeout", {
            dwellMs: this.dwell,
            note: "3_idle_row_passes_sleep",
          });
          return this.sleep("idle_3_passes");
        }
      } while (!this.rows[this.r]?.length && ++guard <= this.rows.length);

      if (!this.rows[this.r]?.length) {
        return this.sleep("no_nonempty_rows");
      }
      this.stepShownAt = this.clock();
      this.ui.showRow(this.r);
    } else {
      const rowLen = this.rows[this.r]?.length || 0;
      if (rowLen === 0) {
        return this.start();
      }
      this.c = (this.c + 1) % rowLen;
      if (this.c === 0 && this.idleLoops++ >= 2) {
        this.logger?.log("scan_timeout", {
          dwellMs: this.dwell,
          row: this.r,
          note: "2_idle_col_passes_escape_to_rows",
        });
        return this.start();
      }
      this.stepShownAt = this.clock();
      this.ui.showCell(this.r, this.c);
    }

    const firstCell = this.state === "COL" && this.c === 0;
    const waitMs = firstCell ? Math.round(this.dwell * 1.5) : this.dwell;
    this.timer = this.setTimer(() => this.step(), waitMs);
  }

  onSwitch() {
    if (this.destroyed) return;
    const now = this.clock();

    if (this.settling) {
      this.logger?.log("press_ignored", {
        dwellMs: this.dwell,
        note: "during_post_selection_settle",
      });
      return;
    }

    this.logger?.log("press_received", {
      dwellMs: this.dwell,
      row: this.r >= 0 ? this.r : "",
      col: this.c >= 0 ? this.c : "",
      note: this.paused ? "resume_from_pause" : this.asleep ? "wake_from_sleep" : this.state,
    });

    this.clearTimer(this.timer);
    this.timer = null;

    if (this.paused) {
      return this.resume();
    }

    if (this.asleep) {
      return this.start();
    }

    if (this.state === "ROW") {
      if (this.r < 0 || !this.rows[this.r]?.length) {
        return this.start();
      }
      this.logger?.log("row_selected", {
        dwellMs: this.dwell,
        row: this.r,
        note: `reaction_ms=${this.stepShownAt ? now - this.stepShownAt : 0}`,
      });
      this.state = "COL";
      this.c = -1;
      this.idleLoops = 0;
      this.step();
      return;
    }

    // COL state -> select item
    const item = this.rows[this.r]?.[this.c];
    if (item == null) {
      return this.start();
    }

    const selectionId = this.nextSelectionId++;
    const selElapsedMs = this.cycleStartedAt != null ? now - this.cycleStartedAt : 0;
    const stepReactionMs = this.stepShownAt != null ? now - this.stepShownAt : 0;

    this.ui.flash(this.r, this.c);
    const meta = {
      row: this.r,
      col: this.c,
      dwellMs: this.dwell,
      selectionId,
      selectionDurationMs: selElapsedMs,
      stepReactionMs,
    };

    this.logger?.log("item_selected", {
      dwellMs: this.dwell,
      row: this.r,
      col: this.c,
      itemLabel: item.display || item.word || item.cmd || "",
      selectionId,
      elapsedMs: selElapsedMs,
      note: `reaction_ms=${stepReactionMs}`,
    });

    const action = this.onSelect(item, meta);

    if (item.cmd === "pause" || action === "pause") {
      return this.pause();
    }
    if (item.cmd === "navigate" || action === "navigate" || action === "stop") {
      return this.stop();
    }

    // Post-selection settle pause so green flash & new suggestions register cleanly
    if (this.settleMs > 0) {
      this.settling = true;
      this.settleTimer = this.setTimer(() => {
        this.settling = false;
        this.settleTimer = null;
        if (!this.destroyed && !this.paused && !this.asleep) {
          this.start();
        }
      }, this.settleMs);
    } else {
      this.start();
    }
  }

  pause(reason = "paused") {
    this._clearTimers();
    this.settling = false;
    this.paused = true;
    this.ui.showPaused(reason);
  }

  resume() {
    if (this.destroyed) return;
    this.start();
  }

  stop() {
    this._clearTimers();
    this.settling = false;
    this.paused = false;
    this.ui.clear();
  }

  sleep(reason = "idle") {
    this._clearTimers();
    this.settling = false;
    this.paused = false;
    this.asleep = true;
    this.ui.clear();
    if (typeof this.ui.showAsleep === "function") {
      this.ui.showAsleep(reason);
    }
  }

  destroy() {
    this.destroyed = true;
    this.stop();
  }

  _clearTimers() {
    if (this.timer != null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
    if (this.settleTimer != null) {
      this.clearTimer(this.settleTimer);
      this.settleTimer = null;
    }
  }
}
