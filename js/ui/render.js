/**
 * Shared DOM rendering helpers for Sahay's single-layer tile design system.
 */

import { normalizeBangla } from "../bangla.js";
import { buildPainFaceSvg } from "../bodymap.js";
import { createSvgIcon } from "../icons.js";

export function setInlineIconLabel(el, iconName, text, size = 16) {
  if (!el) return;
  el.textContent = "";
  const svg = createSvgIcon(iconName, size);
  if (svg) el.appendChild(svg);
  const span = document.createElement("span");
  span.textContent = text;
  el.appendChild(span);
}

export function applyDynamicSignPresentation(btn, item, preview) {
  if (!item || item.kind !== "char") return;
  btn.classList.remove("scan-key--sign-ready", "scan-key--sign-disabled", "scan-key--kar-dynamic");
  if (item.isSmartKar) {
    btn.textContent = "";
    const main = document.createElement("span");
    main.className = "kar-main";
    main.textContent = item.display;
    btn.appendChild(main);
    if (item.hint) {
      const sub = document.createElement("span");
      sub.className = "kar-hint";
      sub.textContent = item.hint;
      btn.appendChild(sub);
    }
    btn.classList.add("scan-key--sign-ready", "scan-key--kar-dynamic");
    return;
  }
  if (item.charType === "sign" || item.charType === "hasanta") {
    if (preview?.canAttachSign && preview?.signBase) {
      btn.textContent = normalizeBangla(preview.signBase + item.output);
      btn.classList.add("scan-key--sign-ready");
    } else {
      btn.textContent = normalizeBangla("ক" + item.output);
      btn.classList.add("scan-key--sign-disabled");
    }
  } else if (item.charType === "chandrabindu" || item.charType === "post_mark") {
    if (preview?.canAttachMark && preview?.signBase) {
      btn.textContent = normalizeBangla(preview.signBase + item.output);
      btn.classList.add("scan-key--sign-ready");
    } else {
      btn.textContent = normalizeBangla("ক" + item.output);
      btn.classList.add("scan-key--sign-disabled");
    }
  }
}

export function updateDynamicSignKeys(targetGrid, rows, targetEd) {
  if (!targetGrid?.cellEls || !rows) return;
  const preview = targetEd.getSignPreviewState();
  rows.forEach((row, rIdx) => {
    row.forEach((item, cIdx) => {
      const btn = targetGrid.cellEls[rIdx]?.[cIdx];
      if (btn && item.kind === "char") {
        applyDynamicSignPresentation(btn, item, preview);
      }
    });
  });
}

export function syncGridCommandLabels(targetGrid, rows) {
  if (!targetGrid?.cellEls || !rows) return;
  rows.forEach((row, rIdx) => {
    row.forEach((item, cIdx) => {
      const btn = targetGrid.cellEls[rIdx]?.[cIdx];
      if (!btn || !item || item.kind !== "cmd") return;

      const labelEl = btn.querySelector(".scan-key-label");
      if (labelEl) labelEl.textContent = item.display;

      const subEl = btn.querySelector(".toggle-state-text, .scan-key-sub");
      if (subEl && item.subLabel !== undefined) {
        subEl.textContent = item.subLabel;
      }

      const dotEl = btn.querySelector(".hl-dot");
      if (dotEl && item.colorDot) {
        dotEl.style.background = item.colorDot;
      }

      if (typeof item.active === "boolean") {
        btn.classList.toggle("is-toggle-on", item.active);
        btn.classList.toggle("is-toggle-off", !item.active);
      } else {
        btn.classList.remove("is-toggle-on", "is-toggle-off");
      }

      btn.classList.toggle("is-limit", Boolean(item.isLimit));
    });
  });
}

export function createKeyButton(item, signPreview = null) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "scan-key";
  btn.tabIndex = -1; // Keep Space dedicated to global single-switch listener

  if (item.kind === "suggestion") {
    btn.classList.add("scan-key--suggestion");
    btn.textContent = item.display;
    return btn;
  }

  if (item.kind === "char") {
    if (["sign", "hasanta", "chandrabindu", "fola", "punct"].includes(item.charType)) {
      btn.classList.add(`scan-key--${item.charType}`);
    }
    btn.textContent = item.display;
    if (signPreview) {
      applyDynamicSignPresentation(btn, item, signPreview);
    }
    return btn;
  }

  // Command tile
  btn.classList.add("scan-key--cmd");
  if (item.role) btn.classList.add(`scan-key--role-${item.role}`);
  if (item.role === "kar_more") btn.classList.add("scan-key--kar-more");
  if (item.isLimit) btn.classList.add("is-limit");
  if (typeof item.active === "boolean") {
    btn.classList.add(item.active ? "is-toggle-on" : "is-toggle-off");
  }

  if (item.face) {
    const faceWrap = document.createElement("span");
    faceWrap.className = "scan-key-face";
    faceWrap.innerHTML = buildPainFaceSvg(item.face);
    btn.appendChild(faceWrap);
  } else if (item.icon) {
    const iconSpan = document.createElement("span");
    iconSpan.className = "scan-key-icon";
    const svg = createSvgIcon(item.icon, 20);
    if (svg) iconSpan.appendChild(svg);
    else iconSpan.textContent = item.icon;
    btn.appendChild(iconSpan);
  }

  const labelSpan = document.createElement("span");
  labelSpan.className = "scan-key-label";
  labelSpan.textContent = item.display;
  btn.appendChild(labelSpan);

  if (Number.isFinite(item.bars) && item.bars > 0) {
    const barsWrap = document.createElement("span");
    barsWrap.className = "pain-bars";
    barsWrap.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) {
      const seg = document.createElement("i");
      if (i < item.bars) seg.classList.add("is-filled");
      barsWrap.appendChild(seg);
    }
    btn.appendChild(barsWrap);
  }

  if (item.isToggle) {
    const sw = document.createElement("span");
    sw.className = "toggle-sw";
    sw.setAttribute("aria-hidden", "true");
    btn.appendChild(sw);
    const stateTxt = document.createElement("span");
    stateTxt.className = "toggle-state-text";
    stateTxt.textContent = item.subLabel || (item.active ? "চালু" : "বন্ধ");
    btn.appendChild(stateTxt);
  } else {
    if (item.colorDot) {
      const dot = document.createElement("span");
      dot.className = "hl-dot";
      dot.style.background = item.colorDot;
      dot.setAttribute("aria-hidden", "true");
      btn.appendChild(dot);
    }
    if (item.subLabel !== undefined) {
      const subSpan = document.createElement("span");
      subSpan.className = "toggle-state-text";
      subSpan.textContent = item.subLabel;
      btn.appendChild(subSpan);
    }
  }

  return btn;
}

export function renderGrid(
  container,
  rows,
  {
    isWrite = false,
    hasQuickReplyRow = false,
    isOverlay = false,
    rowClass = "",
    signPreview = null,
    emptyRow1Text = "ব্যঞ্জন বাছলে এখানে কা, কি, কু আসবে",
    onClick = null,
  } = {}
) {
  container.innerHTML = "";
  const rowEls = [];
  const cellEls = [];
  const sugIdx = hasQuickReplyRow ? 1 : 0;
  const karIdx = hasQuickReplyRow ? 2 : 1;

  rows.forEach((row, rIdx) => {
    const rowEl = document.createElement("div");
    rowEl.className = isOverlay ? "overlay-scan-row" : "scan-row";
    if (rowClass) rowEl.classList.add(rowClass);

    if (isWrite && hasQuickReplyRow && rIdx === 0) {
      rowEl.classList.add("scan-row--quick-reply");
    } else if (isWrite && rIdx === sugIdx) {
      rowEl.classList.add("scan-row--suggestion");
      if (row.length === 0) {
        rowEl.classList.add("scan-row--smart-kar-empty");
        const ph = document.createElement("span");
        ph.className = "smart-kar-placeholder";
        ph.textContent = "এই অংশের জন্য শব্দ পরামর্শ নেই — বর্ণ বেছে লিখুন";
        rowEl.appendChild(ph);
      }
    } else if (isWrite && rIdx === karIdx) {
      // Reserved Smart Kar row (zero vertical layout jump!)
      if (row.length === 0) {
        rowEl.classList.add("scan-row--smart-kar", "scan-row--smart-kar-empty");
        const ph = document.createElement("span");
        ph.className = "smart-kar-placeholder";
        ph.textContent = emptyRow1Text;
        rowEl.appendChild(ph);
      } else {
        rowEl.classList.add("scan-row--smart-kar");
      }
    } else if (isWrite && rIdx === rows.length - 1) {
      rowEl.classList.add("scan-row--actions");
    } else if (isWrite && row.some((k) => k.charType === "vowel") && row.filter((k) => k.charType === "vowel").length >= 4) {
      rowEl.classList.add("scan-row--vowels");
    }

    const rowCells = [];
    row.forEach((item, cIdx) => {
      const btn = createKeyButton(item, signPreview);
      btn.addEventListener("click", () => {
        if (typeof onClick === "function") onClick(item, rIdx, cIdx);
      });
      rowEl.appendChild(btn);
      rowCells.push(btn);
    });

    container.appendChild(rowEl);
    rowEls.push(rowEl);
    cellEls.push(rowCells);
  });

  return { rowEls, cellEls };
}

export function renderInlineNavRow(container, items, onClick) {
  if (!container) return { rowEls: [], cellEls: [] };
  container.innerHTML = "";
  const cells = items.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => {
      if (typeof onClick === "function") onClick(item, 0, cIdx);
    });
    container.appendChild(btn);
    return btn;
  });
  return { rowEls: [container], cellEls: [cells] };
}
