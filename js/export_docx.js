/**
 * Pure-JS Word (.docx) OOXML exporter (no external dependencies, 100% offline).
 *
 * Builds a valid ZIP (STORE method with exact CRC-32) containing ECMA-376
 * WordprocessingML files with UTF-8 Bangla runs, bold (<w:b/> + <w:bCs/>),
 * italic (<w:i/> + <w:iCs/>), underline (<w:u w:val="single"/>), font family,
 * and font size so Microsoft Word, LibreOffice, and Google Docs render Bangla
 * formatting accurately.
 */

const textEncoder = new TextEncoder();

// Standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function xmlEscape(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Split styled runs across newline boundaries into paragraphs of styled runs.
 */
export function splitRunsIntoParagraphs(runs) {
  const paragraphs = [[]];
  for (const run of runs || []) {
    const parts = String(run.text || "").split("\n");
    parts.forEach((part, idx) => {
      if (idx > 0) paragraphs.push([]);
      if (part.length > 0) {
        paragraphs[paragraphs.length - 1].push({
          text: part,
          bold: Boolean(run.bold),
          italic: Boolean(run.italic),
          underline: Boolean(run.underline),
        });
      }
    });
  }
  return paragraphs;
}

export function buildDocumentXml({
  runs = [],
  fontFamily = "Noto Sans Bengali",
  fontSizePx = 28,
} = {}) {
  // Convert CSS px roughly to Word half-points (14pt -> sz=28), clamped cleanly
  const pt = Math.max(11, Math.min(36, Math.round(fontSizePx * 0.65)));
  const halfPt = pt * 2;
  const safeFont = xmlEscape(fontFamily || "Noto Sans Bengali");
  const paragraphs = splitRunsIntoParagraphs(runs);

  const pXml = paragraphs
    .map((pRuns) => {
      if (pRuns.length === 0) {
        return `<w:p><w:pPr><w:spacing w:after="160"/></w:pPr></w:p>`;
      }
      const rXml = pRuns
        .map((r) => {
          const rPrParts = [
            `<w:rFonts w:ascii="${safeFont}" w:hAnsi="${safeFont}" w:cs="${safeFont}"/>`,
            `<w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/>`,
          ];
          if (r.bold) rPrParts.push(`<w:b/><w:bCs/>`);
          if (r.italic) rPrParts.push(`<w:i/><w:iCs/>`);
          if (r.underline) rPrParts.push(`<w:u w:val="single"/>`);
          return `<w:r><w:rPr>${rPrParts.join("")}</w:rPr><w:t xml:space="preserve">${xmlEscape(
            r.text
          )}</w:t></w:r>`;
        })
        .join("");
      return `<w:p><w:pPr><w:spacing w:after="180" w:line="320" w:lineRule="auto"/></w:pPr>${rXml}</w:p>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${pXml}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

/**
 * Create an uncompressed STORE ZIP archive from [{ name, data: Uint8Array | string }].
 */
export function buildZipBytes(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const dataBytes =
      entry.data instanceof Uint8Array
        ? entry.data
        : textEncoder.encode(String(entry.data));
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true);         // version needed 2.0
    lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
    lv.setUint16(8, 0, true);          // method 0 = STORE
    lv.setUint16(10, 0, true);         // mod time
    lv.setUint16(12, 0x5421, true);    // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, dataBytes);

    // Central Directory Header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    centralParts.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOC_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
</Relationships>`;

export function buildDocxBytes({ runs, fontFamily, fontSizePx } = {}) {
  const documentXml = buildDocumentXml({ runs, fontFamily, fontSizePx });
  return buildZipBytes([
    { name: "[Content_Types].xml", data: CONTENT_TYPES_XML },
    { name: "_rels/.rels", data: ROOT_RELS_XML },
    { name: "word/_rels/document.xml.rels", data: DOC_RELS_XML },
    { name: "word/document.xml", data: documentXml },
  ]);
}

export function buildDocxBlob(opts) {
  const bytes = buildDocxBytes(opts);
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
