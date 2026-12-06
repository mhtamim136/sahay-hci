/**
 * Pure-JS Bangla-safe PDF 1.4 exporter (no external dependencies, 100% offline).
 *
 * Uses the browser's own HarfBuzz/DirectWrite text shaper via high-DPI offscreen
 * Canvas so Bangla conjuncts, pre-base vowel signs (ি, ে, ৈ), chandrabindu, and
 * Bold / Italic / Underline formatting render with 100% accuracy, then packages
 * the A4 pages as JPEG XObjects inside a standards-compliant PDF 1.4 binary.
 */

const asciiEncoder = new TextEncoder();

/**
 * Word-wrap rich runs into visual lines using an abstract measureFn(text, style).
 * Preserves Bangla grapheme clusters and formatting attributes per token.
 */
export function layoutRichTextLines(runs, measureFn, maxWidth) {
  const lines = [[]];

  const appendSegment = (text, style) => {
    if (!text) return;
    const currentLine = lines[lines.length - 1];
    const last = currentLine[currentLine.length - 1];
    if (
      last &&
      last.bold === style.bold &&
      last.italic === style.italic &&
      last.underline === style.underline
    ) {
      last.text += text;
      last.width = measureFn(last.text, style);
    } else {
      currentLine.push({
        text,
        bold: Boolean(style.bold),
        italic: Boolean(style.italic),
        underline: Boolean(style.underline),
        width: measureFn(text, style),
      });
    }
  };

  const currentLineWidth = () =>
    lines[lines.length - 1].reduce((acc, seg) => acc + seg.width, 0);

  for (const run of runs || []) {
    const style = {
      bold: Boolean(run.bold),
      italic: Boolean(run.italic),
      underline: Boolean(run.underline),
    };
    const rawLines = String(run.text || "").split("\n");

    rawLines.forEach((lineText, lineIdx) => {
      if (lineIdx > 0) lines.push([]);
      // Tokenize into words and spaces so wrapping happens cleanly at word boundaries
      const tokens = lineText.match(/\S+|\s+/g) || [];
      for (const token of tokens) {
        const tokenW = measureFn(token, style);
        const lineW = currentLineWidth();
        if (lineW > 0 && lineW + tokenW > maxWidth && !/^\s+$/.test(token)) {
          lines.push([]);
        }
        // If a single long word exceeds maxWidth, split safely by grapheme clusters
        if (currentLineWidth() === 0 && tokenW > maxWidth) {
          const seg = new Intl.Segmenter("bn", { granularity: "grapheme" });
          for (const g of seg.segment(token)) {
            const gw = measureFn(g.segment, style);
            if (currentLineWidth() > 0 && currentLineWidth() + gw > maxWidth) {
              lines.push([]);
            }
            appendSegment(g.segment, style);
          }
        } else {
          if (currentLineWidth() === 0 && /^\s+$/.test(token)) continue;
          appendSegment(token, style);
        }
      }
    });
  }

  return lines;
}

/**
 * Assemble a valid PDF 1.4 binary from JPEG-encoded A4 pages.
 * Each page: { jpegBytes: Uint8Array, pixelWidth: number, pixelHeight: number }.
 */
export function buildPdfFromJpegPages(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error("At least one page is required to build a PDF.");
  }

  // A4 in PDF points (72 pt/in): 595.28 x 841.89
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;

  // Object allocation:
  // 1: Catalog
  // 2: Pages
  // For each page i (0..n-1):
  //   pageObj = 3 + i*3
  //   contentObj = 4 + i*3
  //   imageObj = 5 + i*3
  const chunks = [];
  const offsets = []; // 1-based object byte offsets
  let cursor = 0;

  const pushBytes = (u8) => {
    chunks.push(u8);
    cursor += u8.length;
  };
  const pushStr = (s) => pushBytes(asciiEncoder.encode(s));

  pushStr("%PDF-1.4\n");
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const startObj = (id) => {
    offsets[id] = cursor;
    pushStr(`${id} 0 obj\n`);
  };

  const pageIds = pages.map((_, i) => 3 + i * 3);

  startObj(1);
  pushStr("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  startObj(2);
  pushStr(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds
      .map((id) => `${id} 0 R`)
      .join(" ")}] >>\nendobj\n`
  );

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imgId = 5 + i * 3;

    const streamStr = `q\n${PAGE_W.toFixed(2)} 0 0 ${PAGE_H.toFixed(
      2
    )} 0 0 cm\n/Im0 Do\nQ\n`;

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(
        2
      )} ${PAGE_H.toFixed(2)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    startObj(contentId);
    pushStr(
      `<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`
    );

    startObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${p.pixelWidth} /Height ${p.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr("\nendstream\nendobj\n");
  });

  const xrefOffset = cursor;
  const totalObjs = 3 + pages.length * 3;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr("0000000000 65535 f \n");
  for (let id = 1; id < totalObjs; id++) {
    pushStr(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

function dataUrlToBytes(dataUrl) {
  const base64 = dataUrl.split(",")[1];
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Browser renderer: paints Bangla formatted runs onto A4 high-DPI canvases and returns a PDF Blob.
 */
export async function buildPdfBlob({
  runs = [],
  fontFamily = "Noto Sans Bengali",
  fontSizePx = 28,
} = {}) {
  if (typeof document === "undefined") {
    throw new Error("buildPdfBlob requires a browser DOM/Canvas environment.");
  }
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  // A4 at ~150 DPI: crisp Bangla shaping + compact size
  const W = 1240;
  const H = 1754;
  const MARGIN_X = 110;
  const MARGIN_TOP = 150;
  const MARGIN_BOTTOM = 120;
  const MAX_W = W - MARGIN_X * 2;
  const renderPx = Math.max(26, Math.min(64, Math.round(fontSizePx * 1.45)));
  const lineH = Math.round(renderPx * 1.58);

  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = W;
  probeCanvas.height = H;
  const probeCtx = probeCanvas.getContext("2d");

  const fontSpec = (style) =>
    `${style.italic ? "italic " : ""}${style.bold ? "700 " : "400 "}${renderPx}px '${fontFamily}', 'Nirmala UI', sans-serif`;

  const measureFn = (text, style) => {
    probeCtx.font = fontSpec(style);
    return probeCtx.measureText(text).width;
  };

  const wrappedLines = layoutRichTextLines(runs, measureFn, MAX_W);
  const usableH = H - MARGIN_TOP - MARGIN_BOTTOM;
  const linesPerPage = Math.max(1, Math.floor(usableH / lineH));
  const totalPages = Math.max(1, Math.ceil(wrappedLines.length / linesPerPage));

  const pages = [];
  const dateLabel = new Date().toLocaleDateString("bn-BD");

  for (let p = 0; p < totalPages; p++) {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // Clean white A4 page background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // Subtle header & divider
    ctx.fillStyle = "#475569";
    ctx.font = `600 22px '${fontFamily}', 'Nirmala UI', sans-serif`;
    ctx.fillText("সহায় (Sahay) — বাংলা যোগাযোগ নোট", MARGIN_X, 78);
    ctx.textAlign = "right";
    ctx.fillText(`${dateLabel} · পৃষ্ঠা ${p + 1}/${totalPages}`, W - MARGIN_X, 78);
    ctx.textAlign = "left";

    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, 96);
    ctx.lineTo(W - MARGIN_X, 96);
    ctx.stroke();

    // Render body lines
    const slice = wrappedLines.slice(p * linesPerPage, (p + 1) * linesPerPage);
    let y = MARGIN_TOP + renderPx;

    for (const lineSegs of slice) {
      let x = MARGIN_X;
      for (const seg of lineSegs) {
        ctx.font = fontSpec(seg);
        ctx.fillStyle = "#0f172a";
        ctx.fillText(seg.text, x, y);

        if (seg.underline) {
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = Math.max(2, Math.round(renderPx * 0.065));
          const uy = y + Math.max(4, Math.round(renderPx * 0.14));
          ctx.beginPath();
          ctx.moveTo(x, uy);
          ctx.lineTo(x + seg.width, uy);
          ctx.stroke();
        }
        x += seg.width;
      }
      y += lineH;
    }

    const jpegUrl = canvas.toDataURL("image/jpeg", 0.92);
    pages.push({
      jpegBytes: dataUrlToBytes(jpegUrl),
      pixelWidth: W,
      pixelHeight: H,
    });
  }

  const pdfBytes = buildPdfFromJpegPages(pages);
  return new Blob([pdfBytes], { type: "application/pdf" });
}
