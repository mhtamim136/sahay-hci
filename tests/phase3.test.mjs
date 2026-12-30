import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  nextDwell,
  AdaptiveController,
  expectedSelectionMs,
  ADAPTIVE_MIN_DWELL,
  ADAPTIVE_MAX_DWELL,
} from "../js/adaptive.js";
import { buildDocxBytes, buildDocumentXml } from "../js/export_docx.js";
import { layoutRichTextLines, buildPdfFromJpegPages } from "../js/export_pdf.js";
import { Editor } from "../js/editor.js";
import {
  buildWriteRecoveryRow,
  buildMoreActionsRows,
  buildFormatMenuRows,
  buildAdaptiveMenuRows,
} from "../js/layout.js";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

/* 1. Adaptive Speed (Section 6.8) */
run("nextDwell enforces bounds [500, 3000], >=3 errors slows, <=1 error speeds up", () => {
  const mkWin = (errorsCount) =>
    Array.from({ length: 10 }, (_, i) => ({ undone: i < errorsCount }));

  assert.equal(nextDwell(1000, mkWin(0).slice(0, 9), 3000, 3500), 1000); // <10 items -> no change
  assert.equal(nextDwell(1000, mkWin(3), 3000, 3500), 1150);             // >=3 errors -> *1.15
  assert.equal(nextDwell(2800, mkWin(4), 3000, 3500), ADAPTIVE_MAX_DWELL);
  assert.equal(nextDwell(1000, mkWin(1), 3200, 3500), 900);              // <=1 error & fast -> *0.90
  assert.equal(nextDwell(520, mkWin(0), 2000, 3500), ADAPTIVE_MIN_DWELL);
  assert.equal(nextDwell(1000, mkWin(2), 3000, 3500), 1000);             // 2 errors -> stay
  assert.equal(nextDwell(1000, mkWin(0), 4200, 3500), 1000);             // slower than base -> stay
});

run("AdaptiveController stays OFF without baseline, calibrates at fixed speed, tracks anytime undo", () => {
  let dwellChangedEvents = [];
  const ac = new AdaptiveController({
    enabled: true, // should stay false because baseline is null!
    baseline: null,
    onDwellChange: (next, prev, info) => dwellChangedEvents.push({ next, prev, info }),
  });
  assert.equal(ac.enabled, false);
  assert.equal(ac.setEnabled(true), false);

  // Calibrate with 10 selections at fixed 1000ms dwell
  ac.startCalibration();
  for (let i = 1; i <= 10; i++) {
    // Non-typing command should be ignored
    assert.equal(ac.recordSelection({ selectionId: 900 + i, kind: "cmd", dwellMs: 1000 }), null);
    const r = 1;
    const c = i % 4;
    const exp = expectedSelectionMs(r, c, 1000);
    ac.recordSelection({
      selectionId: i,
      kind: "char",
      row: r,
      col: c,
      dwellMs: 1000,
      durationMs: Math.round(exp * 0.95),
    });
  }
  assert.ok(ac.baseline && ac.baseline.baseSelMs > 0);
  assert.equal(ac.calibrating, false);
  assert.equal(ac.enabled, false); // still OFF until user explicitly enables it!

  // Now enable adaptive speed
  assert.equal(ac.setEnabled(true), true);

  // Window of 10 bottom-row selections (Row 4 Col 5) at fast ratio -> should speed up despite large raw ms!
  for (let i = 11; i <= 20; i++) {
    const exp = expectedSelectionMs(4, 5, 1000);
    ac.recordSelection({
      selectionId: i,
      kind: "char",
      row: 4,
      col: 5,
      dwellMs: 1000,
      durationMs: Math.round(exp * 0.88),
    });
  }
  assert.equal(dwellChangedEvents.length, 1);
  assert.equal(dwellChangedEvents[0].next, 900);

  // Next window of 10 at 900ms, but user corrects 3 earlier selections (including #21 corrected at #30 -> no time window!)
  for (let i = 21; i <= 29; i++) {
    const exp = expectedSelectionMs(1, 1, 900);
    ac.recordSelection({
      selectionId: i,
      kind: "char",
      row: 1,
      col: 1,
      dwellMs: 900,
      durationMs: Math.round(exp * 0.9),
    });
  }
  ac.markUndone([21, 23, 25]); // anytime correction
  const exp30 = expectedSelectionMs(1, 1, 900);
  ac.recordSelection({
    selectionId: 30,
    kind: "char",
    row: 1,
    col: 1,
    dwellMs: 900,
    durationMs: Math.round(exp30 * 0.9),
  });
  assert.equal(dwellChangedEvents.length, 2);
  assert.equal(dwellChangedEvents[1].next, Math.round(900 * 1.15));
});

/* 2. Editor Rich Formatting & Last-Word Styling */
run("Editor applies Bold/Italic/Underline without splitting Bangla conjuncts and supports last-word styling", () => {
  const ed = new Editor();
  ed.insertChar("আ", "vowel");
  ed.insertChar("ম", "consonant");
  ed.insertChar("\u09BF", "sign");
  ed.insertSpace();
  ed.toggleStyle("bold");
  ed.insertChar("ক্ষ", "conjunct");
  ed.insertChar("\u09BF", "sign");
  const runs = ed.getRuns();
  assert.equal(runs.length, 2);
  assert.equal(runs[0].text, "আমি ");
  assert.equal(runs[0].bold, false);
  assert.equal(runs[1].text, "ক্ষি");
  assert.equal(runs[1].bold, true);

  // Toggle underline & italic and apply to last word
  ed.toggleStyle("italic");
  ed.toggleStyle("underline");
  assert.equal(ed.applyStyleToLastWord(), true);
  const runs2 = ed.getRuns();
  assert.equal(runs2[1].bold, true);
  assert.equal(runs2[1].italic, true);
  assert.equal(runs2[1].underline, true);

  // Undo restores previous formatting on ক্ষি
  ed.undo();
  const runsAfterUndo = ed.getRuns();
  assert.equal(runsAfterUndo[1].italic, false);
  assert.equal(runsAfterUndo[1].underline, false);

  // clearAllFormatting strips existing bold/italic/underline AND resets activeStyle (undoable)
  ed.clearAllFormatting();
  assert.deepEqual(ed.getActiveStyle(), { bold: false, italic: false, underline: false });
  assert.equal(ed.getRuns().every((r) => !r.bold && !r.italic && !r.underline), true);
  ed.undo();
  assert.equal(ed.getRuns()[1].bold, true);
});

/* 3. Word (.docx) OOXML & ZIP Integrity */
run("export_docx generates valid OOXML with complex-script formatting and passes ZIP CRC check", () => {
  const runs = [
    { text: "আমি ", bold: false, italic: false, underline: false },
    { text: "পানি", bold: true, italic: false, underline: false },
    { text: " খাবো\n", bold: false, italic: true, underline: true },
    { text: "ডাক্তার & নার্স <জরুরি>", bold: true, italic: true, underline: false },
  ];
  const xml = buildDocumentXml({ runs, fontFamily: "Hind Siliguri", fontSizePx: 28 });
  assert.match(xml, /<w:b\/><w:bCs\/>/);
  assert.match(xml, /<w:i\/><w:iCs\/>/);
  assert.match(xml, /<w:u w:val="single"\/>/);
  assert.match(xml, /w:cs="Hind Siliguri"/);
  assert.match(xml, /ডাক্তার &amp; নার্স &lt;জরুরি&gt;/);

  const docxBytes = buildDocxBytes({ runs, fontFamily: "Hind Siliguri", fontSizePx: 28 });
  const tmpFile = path.join(os.tmpdir(), `sahay-test-${Date.now()}.docx`);
  fs.writeFileSync(tmpFile, docxBytes);
  try {
    const out = execFileSync("python", [
      "-c",
      `import zipfile, xml.etree.ElementTree as ET
z = zipfile.ZipFile(r"${tmpFile.replace(/\\/g, "\\\\")}")
assert z.testzip() is None, "CRC error"
names = set(z.namelist())
assert {"[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels", "word/document.xml"} <= names
doc = ET.fromstring(z.read("word/document.xml"))
txt = "".join(doc.itertext())
assert "আমি পানি খাবো" in txt and "ডাক্তার & নার্স <জরুরি>" in txt
print("ZIP_AND_XML_OK")`,
    ], { encoding: "utf-8" });
    assert.match(out, /ZIP_AND_XML_OK/);
  } finally {
    fs.unlinkSync(tmpFile);
  }
});

/* 4. PDF Layout & Multi-page Binary Structure */
run("export_pdf wraps rich lines and emits valid multi-page PDF 1.4 xref binary", () => {
  const measureFn = (text) => text.length * 10;
  const lines = layoutRichTextLines(
    [
      { text: "আমি পানি ", bold: false, italic: false, underline: false },
      { text: "খাবো এবং বিশ্রাম নেবো", bold: true, italic: false, underline: true },
    ],
    measureFn,
    120
  );
  assert.ok(lines.length >= 2, "Expected word wrapping across lines");
  assert.ok(lines.some((l) => l.some((s) => s.bold && s.underline)));

  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdf = buildPdfFromJpegPages([
    { jpegBytes: fakeJpeg, pixelWidth: 1240, pixelHeight: 1754 },
    { jpegBytes: fakeJpeg, pixelWidth: 1240, pixelHeight: 1754 },
  ]);
  const pdfText = Buffer.from(pdf).toString("latin1");
  assert.equal(pdfText.startsWith("%PDF-1.4\n"), true);
  assert.match(pdfText, /\/Type \/Catalog \/Pages 2 0 R/);
  assert.match(pdfText, /\/Type \/Pages \/Count 2 \/Kids \[3 0 R 6 0 R\]/);
  assert.match(pdfText, /\/Filter \/DCTDecode/);
  assert.match(pdfText, /startxref\n\d+\n%%EOF\n$/);

  // Verify xref table contains 9 objects (0 + 8 objects: catalog, pages, 2*(page,content,img))
  const xrefMatch = pdfText.match(/xref\n0 9\n([\s\S]+?)trailer/);
  assert.ok(xrefMatch, "Expected exact xref count 0..9");
  const entryLines = xrefMatch[1].trim().split("\n");
  assert.equal(entryLines.length, 9);
  for (let id = 1; id <= 8; id++) {
    const off = Number(entryLines[id].slice(0, 10));
    assert.equal(pdfText.slice(off, off + `${id} 0 obj`.length), `${id} 0 obj`);
  }
});

/* 5. Phase 3 Layout Rows (unified 10-item action row + আরও কাজ overlay) */
run("Phase 3 layout builders expose Format, PDF, Word, Clear, and Adaptive controls cleanly", () => {
  const row6 = buildWriteRecoveryRow(1);
  assert.equal(row6.length, 10);
  assert.deepEqual(
    row6.map((k) => k.cmd || k.output),
    ["space", "।", "?", "speak", "backspace", "undo", "page2", "navigate", "pause", "more_actions"]
  );
  const more = buildMoreActionsRows().flat().map((k) => k.cmd);
  assert.equal(more.includes("clear_prompt"), true);
  assert.equal(more.includes("menu"), true);
  assert.equal(more.includes("export_pdf"), true);
  assert.equal(more.includes("export_docx"), true);
  assert.equal(more.includes("format_menu"), true);
  assert.equal(more.includes("adaptive_menu"), true);
  assert.equal(more.includes("quick_call"), true);
  const fmt = buildFormatMenuRows({ bold: true, italic: false, underline: true });
  assert.equal(fmt.length, 2);
  assert.match(fmt[0][0].display, /চালু/);
  assert.match(fmt[0][1].display, /বন্ধ/);
  const adp = buildAdaptiveMenuRows({ hasBaseline: false, enabled: false });
  assert.equal(adp[0].length, 4);
});

console.log("\nAll Phase 3 tests passed!");
