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
  caregiverMode,
  onSelectItem,
  onSavePhrase,
  onDeletePhrase,
}) {
  const rows = buildPhraseBoardRows(categories, activeCatId);
  dom.phraseEmergencyRow.innerHTML = "";
  dom.phraseCatCol.innerHTML = "";
  dom.phraseTilesCol.innerHTML = "";
  dom.phraseNavRow.innerHTML = "";

  const rowEls = [];
  const cellEls = [];

  // Row 0: Always-visible Emergency Row (শ্বাস নিতে কষ্ট হচ্ছে | ব্যথা করছে | ডাক্তার ডাকুন | ডাকুন)
  const emRow = rows[0] || [];
  const emCells = emRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => onSelectItem(item, 0, cIdx));
    dom.phraseEmergencyRow.appendChild(btn);
    return btn;
  });
  rowEls.push(dom.phraseEmergencyRow);
  cellEls.push(emCells);

  // Row 1: Categories
  const catRow = rows[1] || [];
  const catCells = catRow.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => onSelectItem(item, 1, cIdx));
    dom.phraseCatCol.appendChild(btn);
    return btn;
  });
  rowEls.push(dom.phraseCatCol);
  cellEls.push(catCells);

  // Rows 2..k: Expanding 2-column phrase rows
  const navIdx = rows.length - 1;
  if (navIdx <= 2) {
    const emptyEl = document.createElement("div");
    emptyEl.className = "phrase-empty-state";
    emptyEl.textContent = "এই বিভাগে এখনো কোনো বাক্য নেই — পরিচর্যাকারী মোডে যোগ করুন।";
    dom.phraseTilesCol.appendChild(emptyEl);
  }
  for (let rIdx = 2; rIdx < navIdx; rIdx++) {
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
