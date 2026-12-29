/**
 * Phrases Board Renderer: Always-visible Emergency Row (Step 4) + Categories + Expanding Tiles + Caregiver Editor.
 */

import { buildPhraseBoardRows } from "../layout.js";
import { createKeyButton } from "./render.js";

export function renderCaregiverPhraseEditor({
  dom,
  categories,
  activeCatId,
  caregiverMode,
  onSavePhrase,
  onDeletePhrase,
}) {
  if (!dom.caregiverPhraseBox) return;
  dom.caregiverPhraseBox.classList.toggle("is-hidden", !caregiverMode);
  if (!caregiverMode) return;

  const activeCat = categories.find((c) => c.id === activeCatId) || categories[0];
  dom.caregiverPhraseList.innerHTML = "";
  if (!activeCat) return;

  activeCat.phrases.forEach((p) => {
    const item = document.createElement("div");
    item.className = "cg-phrase-item";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "cg-input";
    input.value = p.text;

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "btn-utility";
    saveBtn.textContent = "সংরক্ষণ";
    saveBtn.addEventListener("click", () => onSavePhrase(activeCat.id, p.id, input.value.trim()));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-utility btn-utility--danger";
    delBtn.textContent = "মুছুন";
    delBtn.addEventListener("click", () => onDeletePhrase(activeCat.id, p));

    item.append(input, saveBtn, delBtn);
    dom.caregiverPhraseList.appendChild(item);
  });
}

export function renderPhraseBoardDOM({
  dom,
  categories,
  activeCatId,
  topPhrases = [],
  caregiverMode,
  onSelectItem,
  onSavePhrase,
  onDeletePhrase,
}) {
  const hasTop = Array.isArray(topPhrases) && topPhrases.length > 0;
  const rows = buildPhraseBoardRows(categories, activeCatId, hasTop ? topPhrases : []);
  dom.phraseEmergencyRow.innerHTML = "";
  if (dom.phraseFrequentRow) dom.phraseFrequentRow.innerHTML = "";
  dom.phraseFrequentWrap?.classList.toggle("is-hidden", !hasTop);
  dom.phraseCatCol.innerHTML = "";
  dom.phraseTilesCol.innerHTML = "";
  dom.phraseNavRow.innerHTML = "";

  const rowEls = [];
  const cellEls = [];

  // Row 0: Quick Reply Row (হ্যাঁ | না | পানি | ব্যথা | ডাকুন)
  const emRow = rows[0] || [];
  const emCells = emRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => onSelectItem(item, 0, cIdx));
    dom.phraseEmergencyRow.appendChild(btn);
    return btn;
  });
  rowEls.push(dom.phraseEmergencyRow);
  cellEls.push(emCells);

  let nextIdx = 1;
  // Optional Feature 4 Row: "এখন বেশি বলেন" (max 4 phrases)
  if (hasTop && dom.phraseFrequentRow) {
    const topRow = rows[nextIdx] || [];
    const topCells = topRow.map((item, cIdx) => {
      const btn = createKeyButton(item);
      btn.addEventListener("click", () => onSelectItem(item, nextIdx, cIdx));
      dom.phraseFrequentRow.appendChild(btn);
      return btn;
    });
    rowEls.push(dom.phraseFrequentRow);
    cellEls.push(topCells);
    nextIdx++;
  }

  // Categories row
  const catIdx = nextIdx;
  const catRow = rows[catIdx] || [];
  const catCells = catRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => onSelectItem(item, catIdx, cIdx));
    dom.phraseCatCol.appendChild(btn);
    return btn;
  });
  rowEls.push(dom.phraseCatCol);
  cellEls.push(catCells);

  // Expanding 2-column phrase rows
  const phraseStartIdx = catIdx + 1;
  const navIdx = rows.length - 1;
  if (navIdx <= phraseStartIdx) {
    const emptyEl = document.createElement("div");
    emptyEl.className = "phrase-empty-state";
    emptyEl.textContent = "এই বিভাগে এখনো কোনো বাক্য নেই — পরিচর্যাকারী মোডে যোগ করুন।";
    dom.phraseTilesCol.appendChild(emptyEl);
  }
  for (let rIdx = phraseStartIdx; rIdx < navIdx; rIdx++) {
    const pRowEl = document.createElement("div");
    pRowEl.className = "scan-row scan-row--phrases";
    const pCells = rows[rIdx].map((item, cIdx) => {
      const btn = createKeyButton(item);
      btn.addEventListener("click", () => onSelectItem(item, rIdx, cIdx));
      pRowEl.appendChild(btn);
      return btn;
    });
    dom.phraseTilesCol.appendChild(pRowEl);
    rowEls.push(pRowEl);
    cellEls.push(pCells);
  }

  // Final row: Write / Menu / Pause / ডাকুন
  const navRow = rows[navIdx] || [];
  const navCells = navRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => onSelectItem(item, navIdx, cIdx));
    dom.phraseNavRow.appendChild(btn);
    return btn;
  });
  rowEls.push(dom.phraseNavRow);
  cellEls.push(navCells);

  renderCaregiverPhraseEditor({
    dom,
    categories,
    activeCatId,
    caregiverMode,
    onSavePhrase,
    onDeletePhrase,
  });

  return { rows, grid: { rowEls, cellEls } };
}
