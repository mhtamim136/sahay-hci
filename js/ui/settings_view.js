/**
 * Patient 4-Row Single-Color Settings UI + Caregiver Settings Form Synchronization (Step 3).
 */

import { toBnDigits } from "../bangla.js";
import { createSvgIcon } from "../icons.js";
import { buildPatientSettingsRows } from "../layout.js";
import { FONT_OPTIONS } from "../storage.js";
import { formatShortVoiceLabel } from "../tts.js";
import { createKeyButton, syncGridCommandLabels } from "./render.js";

const ROW_META = [
  { icon: "clock", title: "আলোর গতি", desc: "আলো কত তাড়াতাড়ি সরবে", meter: true },
  { icon: "type", title: "অক্ষরের আকার", desc: "কিবোর্ড ও লেখা দুটোই", meter: true },
  { icon: "volume", title: "শব্দ", desc: "বিপ আর কথা", meter: false },
  { icon: "eye", title: "দেখতে আরাম", desc: "পর্দা আর আলোর রং", meter: false },
];

function computeSpeedLevel(settings) {
  const minD = Number(settings.patientMinDwell) || 800;
  const maxD = Number(settings.patientMaxDwell) || 2500;
  if (maxD <= minD) return 3;
  const ratio = (maxD - settings.dwellMs) / (maxD - minD);
  return Math.min(5, Math.max(1, Math.round(1 + ratio * 4)));
}

function computeSizeLevel(settings) {
  const ratio = (settings.kbdFontSize - 18) / (44 - 18);
  return Math.min(5, Math.max(1, Math.round(1 + ratio * 4)));
}

function buildMeterEl(filledCount) {
  const meter = document.createElement("span");
  meter.className = "meter";
  for (let i = 0; i < 5; i++) {
    const seg = document.createElement("i");
    if (i < filledCount) seg.classList.add("is-filled");
    meter.appendChild(seg);
  }
  return meter;
}

function updateMeterEl(meterEl, filledCount) {
  if (!meterEl) return;
  [...meterEl.children].forEach((seg, i) => {
    seg.classList.toggle("is-filled", i < filledCount);
  });
}

export function renderPatientSettingsDOM(container, settings, onClick) {
  const rows = buildPatientSettingsRows({ settings });
  container.innerHTML = "";
  const rowEls = [];
  const cellEls = [];

  for (let rIdx = 0; rIdx < 4; rIdx++) {
    const meta = ROW_META[rIdx];
    const items = rows[rIdx] || [];
    const rowEl = document.createElement("div");
    rowEl.className = "scan-row setting-row";

    const metaEl = document.createElement("div");
    metaEl.className = "setting-meta";
    const ic = document.createElement("div");
    ic.className = "setting-ic";
    const svg = createSvgIcon(meta.icon, 32);
    if (svg) ic.appendChild(svg);
    const txt = document.createElement("div");
    const title = document.createElement("div");
    title.className = "setting-title";
    title.textContent = meta.title;
    const desc = document.createElement("div");
    desc.className = "setting-desc";
    desc.textContent = meta.desc;
    txt.append(title, desc);
    metaEl.append(ic, txt);

    const ctl = document.createElement("div");
    ctl.className = "setting-ctl";

    const rowCells = [];
    items.forEach((item, cIdx) => {
      if (meta.meter && cIdx === 1) {
        const valBox = document.createElement("div");
        valBox.className = "setting-val";
        valBox.setAttribute("aria-live", "polite");
        const valSpan = document.createElement("span");
        valSpan.dataset.readout = String(rIdx);
        if (rIdx === 0) {
          valSpan.textContent = `${toBnDigits((settings.dwellMs / 1000).toFixed(1))} সেকেন্ড`;
        } else {
          valSpan.textContent = "ক";
          valSpan.style.fontSize = `${Math.max(22, Math.min(48, settings.kbdFontSize))}px`;
        }
        const meterEl = buildMeterEl(
          rIdx === 0 ? computeSpeedLevel(settings) : computeSizeLevel(settings)
        );
        meterEl.dataset.meter = String(rIdx);
        valBox.append(valSpan, meterEl);
        ctl.appendChild(valBox);
      }

      const btn = createKeyButton(item);
      btn.addEventListener("click", () => {
        if (typeof onClick === "function") onClick(item, rIdx, cIdx);
      });
      ctl.appendChild(btn);
      rowCells.push(btn);
    });

    rowEl.append(metaEl, ctl);
    container.appendChild(rowEl);
    rowEls.push(rowEl);
    cellEls.push(rowCells);
  }

  // Row 4: Bottom navigation row (লিখতে ফিরে যাই | মেনু | বিরতি | ডাকুন)
  const navRow = document.createElement("div");
  navRow.className = "scan-row settings-nav-row";
  const navItems = rows[4] || [];
  const navCells = navItems.map((item, cIdx) => {
    const btn = createKeyButton(item);
    btn.addEventListener("click", () => {
      if (typeof onClick === "function") onClick(item, 4, cIdx);
    });
    navRow.appendChild(btn);
    return btn;
  });
  container.appendChild(navRow);
  rowEls.push(navRow);
  cellEls.push(navCells);

  return { rows, grid: { rowEls, cellEls } };
}

/**
 * In-place update so changing a value NEVER redraws the whole page or jumps the scanner!
 */
export function syncPatientSettingsDOM(container, grid, settings) {
  if (!container) return;
  const rows = buildPatientSettingsRows({ settings });
  const speedVal = container.querySelector('[data-readout="0"]');
  if (speedVal) speedVal.textContent = `${toBnDigits((settings.dwellMs / 1000).toFixed(1))} সেকেন্ড`;
  updateMeterEl(container.querySelector('[data-meter="0"]'), computeSpeedLevel(settings));

  const sizeVal = container.querySelector('[data-readout="1"]');
  if (sizeVal) sizeVal.style.fontSize = `${Math.max(22, Math.min(48, settings.kbdFontSize))}px`;
  updateMeterEl(container.querySelector('[data-meter="1"]'), computeSizeLevel(settings));

  if (grid?.cellEls?.length === 5) {
    syncGridCommandLabels(grid, rows);
  }
  return rows;
}

export function populateFontSelects(dom) {
  [dom.setKbdFont, dom.setEditorFont].forEach((sel) => {
    if (!sel || sel.options.length > 0) return;
    FONT_OPTIONS.forEach((f) => {
      const opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = `${f.label} — ${f.desc}`;
      sel.appendChild(opt);
    });
  });
}

export function populateVoiceSelect(dom, tts, voiceURI) {
  if (!dom.setVoice) return;
  const info = tts.getStatusSummary();
  dom.setVoice.innerHTML = "";
  if (info.banglaVoices.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "কোনো বাংলা ভয়েস পাওয়া যায়নি";
    dom.setVoice.appendChild(opt);
    return;
  }
  const autoOpt = document.createElement("option");
  autoOpt.value = "";
  autoOpt.textContent = "স্বয়ংক্রিয় (সেরা বাংলা ভয়েস)";
  dom.setVoice.appendChild(autoOpt);
  info.banglaVoices.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v.voiceURI;
    opt.textContent = formatShortVoiceLabel(v);
    opt.title = `${v.name} (${v.lang})`;
    dom.setVoice.appendChild(opt);
  });
  dom.setVoice.value = voiceURI || "";
}

export function syncCaregiverControls(dom, settings, personalModel) {
  populateFontSelects(dom);
  if (dom.lblKbdFontMeta) {
    dom.lblKbdFontMeta.textContent = `${settings.kbdFont}, ${toBnDigits(settings.kbdFontSize)}px`;
  }
  if (dom.lblEditorFontMeta) {
    dom.lblEditorFontMeta.textContent = `${settings.editorFont}, ${toBnDigits(settings.editorFontSize)}px`;
  }
  if (dom.setAppTheme) dom.setAppTheme.value = settings.appTheme || "day";
  if (dom.setWriteLayout) dom.setWriteLayout.value = settings.writeLayout || "frequency";
  if (dom.setBoardMode) dom.setBoardMode.value = settings.boardMode || "full";
  if (dom.setSoundFeedback) dom.setSoundFeedback.value = settings.soundFeedback ? "true" : "false";
  if (dom.setAutoSpeak) dom.setAutoSpeak.value = settings.autoSpeakWord ? "true" : "false";
  if (dom.setTimeAware) dom.setTimeAware.value = settings.timeAwareEnabled === false ? "false" : "true";
  if (dom.setGeminiEnabled) dom.setGeminiEnabled.value = settings.geminiEnabled ? "true" : "false";
  if (dom.setKbdFont) dom.setKbdFont.value = settings.kbdFont;
  if (dom.setKbdSize) dom.setKbdSize.value = String(settings.kbdFontSize);
  if (dom.valKbdSize) dom.valKbdSize.textContent = toBnDigits(settings.kbdFontSize);
  if (dom.setEditorFont) dom.setEditorFont.value = settings.editorFont;
  if (dom.setEditorSize) dom.setEditorSize.value = String(settings.editorFontSize);
  if (dom.valEditorSize) dom.valEditorSize.textContent = toBnDigits(settings.editorFontSize);
  if (dom.setDwell) dom.setDwell.value = String(settings.dwellMs);
  if (dom.valDwell) dom.valDwell.textContent = toBnDigits(settings.dwellMs);
  if (dom.setMinDwell) dom.setMinDwell.value = String(settings.patientMinDwell ?? 800);
  if (dom.valMinDwell) dom.valMinDwell.textContent = toBnDigits(settings.patientMinDwell ?? 800);
  if (dom.setMaxDwell) dom.setMaxDwell.value = String(settings.patientMaxDwell ?? 2500);
  if (dom.valMaxDwell) dom.valMaxDwell.textContent = toBnDigits(settings.patientMaxDwell ?? 2500);
  if (dom.setPainCancelSec) dom.setPainCancelSec.value = String(settings.painCancelSec ?? 4);
  if (dom.valPainCancelSec) dom.valPainCancelSec.textContent = toBnDigits(settings.painCancelSec ?? 4);
  if (dom.setHlTheme) dom.setHlTheme.value = settings.highlightTheme;
  if (dom.setHlSize) dom.setHlSize.value = settings.highlightSize;
  if (dom.setSessionLabel) dom.setSessionLabel.value = settings.sessionLabel;
  if (dom.setVoice && dom.setVoice.options.length > 0) {
    dom.setVoice.value = settings.voiceURI || "";
  }
  if (dom.personalModelBadge) {
    const wc = Object.keys(personalModel.words || {}).length;
    const bc = Object.keys(personalModel.bigrams || {}).length;
    dom.personalModelBadge.textContent = `শেখা শব্দ: ${toBnDigits(wc)} · জোড়া: ${toBnDigits(bc)}`;
  }
}
