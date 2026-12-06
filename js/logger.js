/**
 * Event-based CSV logger (Section 6.8).
 * Logs: press_received, press_ignored, row_selected, item_selected,
 *       undo, scan_timeout, dwell_changed, trial_completed.
 */

const CSV_COLUMNS = [
  "timestamp",
  "elapsed_ms",
  "event_type",
  "dwell_ms",
  "session_label",
  "layout_mode",
  "row",
  "col",
  "item_label",
  "selection_id",
  "undone",
  "target_sentence",
  "note",
];

function csvEscape(val) {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export class Logger {
  constructor({ sessionLabel = "hand", layoutMode = "frequency_only", targetSentence = "" } = {}) {
    this.sessionLabel = sessionLabel === "foot" ? "foot" : "hand";
    this.layoutMode = layoutMode;
    this.targetSentence = targetSentence;
    this.startedAt = Date.now();
    this.events = [];
    this.selectionIndex = new Map(); // selectionId -> event row reference
  }

  setSessionLabel(label) {
    this.sessionLabel = label === "foot" ? "foot" : "hand";
  }

  setLayoutMode(mode) {
    this.layoutMode = mode;
  }

  setTargetSentence(sentence) {
    this.targetSentence = sentence || "";
  }

  log(eventType, details = {}) {
    const now = Date.now();
    const row = {
      timestamp: new Date(now).toISOString(),
      elapsed_ms: details.elapsedMs ?? now - this.startedAt,
      event_type: eventType,
      dwell_ms: details.dwellMs ?? "",
      session_label: details.sessionLabel || this.sessionLabel,
      layout_mode: details.layoutMode || this.layoutMode,
      row: details.row ?? "",
      col: details.col ?? "",
      item_label: details.itemLabel ?? "",
      selection_id: details.selectionId ?? "",
      undone: details.undone ? "true" : "false",
      target_sentence: details.targetSentence ?? this.targetSentence,
      note: details.note ?? "",
    };
    this.events.push(row);
    if (eventType === "item_selected" && details.selectionId != null) {
      this.selectionIndex.set(details.selectionId, row);
    }
    return row;
  }

  markSelectionUndone(selectionIds) {
    for (const id of selectionIds) {
      const entry = this.selectionIndex.get(id);
      if (entry) entry.undone = "true";
    }
  }

  getEvents() {
    return this.events;
  }

  clear() {
    this.events = [];
    this.selectionIndex.clear();
    this.startedAt = Date.now();
  }

  toCSV({ withBOM = true } = {}) {
    const header = CSV_COLUMNS.join(",");
    const lines = this.events.map((ev) =>
      CSV_COLUMNS.map((col) => csvEscape(ev[col])).join(",")
    );
    const body = [header, ...lines].join("\r\n");
    return withBOM ? "\uFEFF" + body : body;
  }
}
