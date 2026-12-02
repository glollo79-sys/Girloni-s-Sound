const PADS_PER_BANK = 16;
const LONG_PRESS_MS = 300;
const MIN_SLICE_GAP = 0.05;
const VU_SEGMENTS = 20;
const ALL_FX_NAMES = ["lowpass", "highpass", "delay", "drive", "reverb", "crush", "chop", "flange"];

const PENTA_OFFSETS = [0, 2, 3, 5, 7, 10, 12, 14, 15, 17, 19, 22, 24, 26, 27, 29];
const CHROM_OFFSETS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

let mediaStream = null;
let mediaRecorder = null;
let recChunks = [];
let pressTimer = null;
let recordingKey = null;
let isRecording = false;

let activeBank = "A";
let activeTab = "sample";
let selectedKey = null;
let currentSelectedBuffer = null;
let currentProjectName = "Nuovo Progetto";

let padsData = {};
let seqState = window.GirloniStorage.createDefaultSeq();

let isSeqPlaying = false;
let isSeqRecording = false;
let isMetroOn = false;
let isFxHold = false;
let isSelectMode = false;
let isOverwriteMode = false;
let isKeysMode = false;
let keysScale = "penta"; // "penta" | "chrom"

let seqLoopStartTime = 0;
let seqTimer = null;
let lastTriggeredStep = -1;
let beatLedTimeout = null;
let playheadRaf = null;

let masterRecTimer = null;
let masterRecStartMs = 0;

let isResamplingToPad = false;
let resampleTargetKey = null;

let savePadsTimer = null;
let saveSeqTimer = null;

function getActivePattern() {
  return seqState.patterns[seqState.activePattern] || seqState.patterns[0];
}

function scheduleSavePads(delayMs = 300) {
  if (savePadsTimer) clearTimeout(savePadsTimer);
  savePadsTimer = setTimeout(() => {
    savePadsTimer = null;
    window.GirloniStorage.savePads(padsData);
  }, delayMs);
}

async function flushSavePads() {
  if (savePadsTimer) {
    clearTimeout(savePadsTimer);
    savePadsTimer = null;
  }
  await window.GirloniStorage.savePads(padsData);
}

function scheduleSaveSeq(delayMs = 300) {
  if (saveSeqTimer) clearTimeout(saveSeqTimer);
  saveSeqTimer = setTimeout(() => {
    saveSeqTimer = null;
    window.GirloniStorage.saveSeq(seqState);
  }, delayMs);
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function sanitizeFileName(name) {
  return (name || "progetto")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-_]+/gi, "-")
    .replace(/^-+|-+$/g, "") || "progetto";
}

function semitoneToLabel(offset) {
  const note = NOTE_NAMES[offset % 12];
  const oct = Math.floor(offset / 12);
  return `${note}${oct > 0 ? `+${oct}` : ""}`;
}

// DOM REFERENCES
const projectBadgeEl = document.getElementById("projectBadge");
const newProjectBtnEl = document.getElementById("newProjectBtn");
const exportKitBtnEl = document.getElementById("exportKitBtn");
const importKitBtnEl = document.getElementById("importKitBtn");
const kitFileInputEl = document.getElementById("kitFileInput");
const recOutBtnEl = document.getElementById("recOutBtn");
const stopAllBtnEl = document.getElementById("stopAllBtn");
const helpBtnEl = document.getElementById("helpBtn");
const helpModalEl = document.getElementById("helpModal");
const closeHelpBtnEl = document.getElementById("closeHelpBtn");

const padsPanelEl = document.getElementById("padsPanel");
const selectModeBtnEl = document.getElementById("selectModeBtn");
const overwriteModeBtnEl = document.getElementById("overwriteModeBtn");
const keysModeBtnEl = document.getElementById("keysModeBtn");
const keysScaleBtnEl = document.getElementById("keysScaleBtn");
const modeBannerEl = document.getElementById("modeBanner");
const padGridEl = document.getElementById("padGrid");
const bankBadgeEl = document.getElementById("bankBadge");
const vuMeterEl = document.getElementById("vuMeter");
const vuPadNameEl = document.getElementById("vuPadName");
const topBpmValEl = document.getElementById("topBpmVal");

const padNameInputEl = document.getElementById("padNameInput");
const padDurationLabelEl = document.getElementById("padDurationLabel");
const startRangeEl = document.getElementById("startRange");
const endRangeEl = document.getElementById("endRange");
const startValEl = document.getElementById("startVal");
const endValEl = document.getElementById("endVal");
const chop4BtnEl = document.getElementById("chop4Btn");
const chop8BtnEl = document.getElementById("chop8Btn");
const resampleBtnEl = document.getElementById("resampleBtn");
const waveCanvasEl = document.getElementById("waveCanvas");
const importBtnEl = document.getElementById("importBtn");
const clearBtnEl = document.getElementById("clearBtn");
const fileInputEl = document.getElementById("fileInput");

// PAD CTRL
const volValEl = document.getElementById("volVal");
const volFaderTrackEl = document.getElementById("volFaderTrack");
const volFaderFillEl = document.getElementById("volFaderFill");
const volFaderThumbEl = document.getElementById("volFaderThumb");
const resetVolBtnEl = document.getElementById("resetVolBtn");

const pitchValEl = document.getElementById("pitchVal");
const pitchFaderTrackEl = document.getElementById("pitchFaderTrack");
const pitchFaderFillEl = document.getElementById("pitchFaderFill");
const pitchFaderThumbEl = document.getElementById("pitchFaderThumb");
const resetPitchBtnEl = document.getElementById("resetPitchBtn");

const panValEl = document.getElementById("panVal");
const panFaderTrackEl = document.getElementById("panFaderTrack");
const panFaderFillEl = document.getElementById("panFaderFill");
const panFaderThumbEl = document.getElementById("panFaderThumb");
const resetPanBtnEl = document.getElementById("resetPanBtn");

const toneValEl = document.getElementById("toneVal");
const toneFaderTrackEl = document.getElementById("toneFaderTrack");
const toneFaderFillEl = document.getElementById("toneFaderFill");
const toneFaderThumbEl = document.getElementById("toneFaderThumb");
const resetToneBtnEl = document.getElementById("resetToneBtn");

const atkRangeEl = document.getElementById("atkRange");
const relRangeEl = document.getElementById("relRange");
const atkValEl = document.getElementById("atkVal");
const relValEl = document.getElementById("relVal");
const resetAtkBtnEl = document.getElementById("resetAtkBtn");
const resetRelBtnEl = document.getElementById("resetRelBtn");

const chokeButtonsEl = document.getElementById("chokeButtons");
const loopBtnEl = document.getElementById("loopBtn");
const revBtnEl = document.getElementById("revBtn");
const oneShotBtnEl = document.getElementById("oneShotBtn");

const sampleSectionEl = document.getElementById("sampleSection");
const sequenceSectionEl = document.getElementById("sequenceSection");
const performSectionEl = document.getElementById("performSection");

const metroBtnEl = document.getElementById("metroBtn");
const beatLedEl = document.getElementById("beatLed");
const playSeqBtnEl = document.getElementById("playSeqBtn");
const perfPlayBtnEl = document.getElementById("perfPlayBtn");
const recSeqBtnEl = document.getElementById("recSeqBtn");
const clearSeqBtnEl = document.getElementById("clearSeqBtn");
const bpmRangeEl = document.getElementById("bpmRange");
const barsRangeEl = document.getElementById("barsRange");
const bpmValEl = document.getElementById("bpmVal");
const barsValEl = document.getElementById("barsVal");
const seqStepLabelEl = document.getElementById("seqStepLabel");
const seqEventsLabelEl = document.getElementById("seqEventsLabel");
const seqLedBarEl = document.getElementById("seqLedBar");
const seqPatternBtnsEl = document.getElementById("seqPatternBtns");
const perfPatternBtnsEl = document.getElementById("perfPatternBtns");

const holdFxBtnEl = document.getElementById("holdFxBtn");
const resetFxBtnEl = document.getElementById("resetFxBtn");

function updateProjectBadge() {
  if (projectBadgeEl) {
    projectBadgeEl.textContent = currentProjectName;
  }
}

// 16-STEP LED BAR INIT & UPDATE
const stepLedEls = [];
function initSeqLedBar() {
  seqLedBarEl.innerHTML = "";
  for (let i = 0; i < 16; i++) {
    const el = document.createElement("div");
    el.className = `step-led ${i % 4 === 0 ? "beat-start" : ""}`;
    seqLedBarEl.appendChild(el);
    stepLedEls.push(el);
  }
}

function updateSeqLedBar(currentStepInLoop = -1) {
  const pat = getActivePattern();
  const currentBarStep = currentStepInLoop >= 0 ? currentStepInLoop % 16 : -1;
  const activeBarOffset = currentStepInLoop >= 0 ? Math.floor(currentStepInLoop / 16) * 16 : 0;

  for (let i = 0; i < 16; i++) {
    const stepIdx = activeBarOffset + i;
    const hasHit = pat.events.some((ev) => ev.step === stepIdx);
    const led = stepLedEls[i];
    if (!led) continue;
    led.classList.toggle("has-hit", hasHit);
    led.classList.toggle("current", i === currentBarStep);
  }
}

// VU METER INIT & LOOP
const vuSegEls = [];
function initVuMeter() {
  vuMeterEl.innerHTML = "";
  for (let i = 0; i < VU_SEGMENTS; i++) {
    const seg = document.createElement("div");
    seg.className = "vu-seg";
    vuMeterEl.appendChild(seg);
    vuSegEls.push(seg);
  }

  const updateVu = () => {
    const level = window.GirloniAudio.getMasterLevel();
    const litCount = Math.round(level * VU_SEGMENTS);
    for (let i = 0; i < VU_SEGMENTS; i++) {
      const seg = vuSegEls[i];
      seg.classList.remove("on-low", "on-mid", "on-high");
      if (i < litCount) {
        if (i >= VU_SEGMENTS - 3) seg.classList.add("on-high");
        else if (i >= VU_SEGMENTS - 7) seg.classList.add("on-mid");
        else seg.classList.add("on-low");
      }
    }
    requestAnimationFrame(updateVu);
  };
  requestAnimationFrame(updateVu);
}

function updateSelectedPadHighlight() {
  if (isKeysMode) return;
  padGridEl.querySelectorAll(".pad").forEach((el) => {
    el.classList.toggle("selected", el.dataset.padKey === selectedKey);
  });
}

// STADIO ZERO: NUOVO PROGETTO
async function resetToFactoryZero({ askConfirm = true } = {}) {
  if (askConfirm) {
    const ok = confirm(
      "Vuoi riportare tutta la console allo stadio zero?\n\nVerranno caricati i 16 suoni di fabbrica sul BANK A, svuotati B/C/D, azzerati gli effetti e tutti gli 8 pattern."
    );
    if (!ok) return;
  }

  window.GirloniAudio.stopAll();
  stopSequencer();
  stopPlayheadLoop();
  resetAllFxUi();
  isFxHold = false;
  if (holdFxBtnEl) {
    holdFxBtnEl.textContent = "HOLD: OFF";
    holdFxBtnEl.classList.remove("is-on-violet");
  }
  isSelectMode = false;
  isOverwriteMode = false;
  isKeysMode = false;
  updatePadModesUi();

  newProjectBtnEl.disabled = true;
  newProjectBtnEl.textContent = "CARICO...";

  try {
    window.GirloniAudio.clearCache();
    padsData = await window.GirloniFactoryKit.generateFactoryBankA();
    seqState = window.GirloniStorage.createDefaultSeq();
    currentProjectName = "Nuovo Progetto";
    activeBank = "A";
    bankBadgeEl.textContent = "BANK A";
    document.querySelectorAll(".bank-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.bank === "A");
    });

    await flushSavePads();
    await window.GirloniStorage.saveSeq(seqState);

    selectedKey = "A1";
    updateProjectBadge();
    updateSeqUi();
    await syncEditor();
    renderGrid();
  } finally {
    newProjectBtnEl.disabled = false;
    newProjectBtnEl.textContent = "↺ NUOVO";
  }
}

newProjectBtnEl.addEventListener("click", () => resetToFactoryZero({ askConfirm: true }));

// AUTO-CHOP LEGGERO
async function performAutoChop(numSlices, btnEl) {
  if (!selectedKey || !padsData[selectedKey] || !currentSelectedBuffer) {
    alert("Seleziona prima un pad con un sample carico da tagliare.");
    return;
  }

  const srcItem = padsData[selectedKey];
  const start = srcItem.start ?? 0;
  const end = srcItem.end ?? currentSelectedBuffer.duration;
  const span = end - start;

  if (span < MIN_SLICE_GAP * numSlices) {
    alert("La selezione START-END è troppo corta per questo numero di tagli.");
    return;
  }

  const emptyKeys = [];
  for (let i = 1; i <= PADS_PER_BANK; i++) {
    const k = `${activeBank}${i}`;
    if (!padsData[k]) emptyKeys.push(k);
  }

  if (emptyKeys.length === 0) {
    alert(`Nessun pad vuoto disponibile nel BANK ${activeBank}. Cambia banco o svuota qualche pad.`);
    return;
  }

  const origLabel = btnEl.textContent;
  btnEl.textContent = "TAGLIO...";
  btnEl.disabled = true;

  try {
    const actualSlices = Math.min(numSlices, emptyKeys.length);
    const sliceLen = span / numSlices;
    const baseName = (srcItem.name || selectedKey).slice(0, 12);

    for (let idx = 0; idx < actualSlices; idx++) {
      const targetKey = emptyKeys[idx];
      const sStart = start + idx * sliceLen;
      const sEnd = sStart + sliceLen;

      const sliceBlob = window.GirloniAudio.audioBufferToWavBlob(currentSelectedBuffer, sStart, sEnd);
      const sliceDataUrl = await blobToDataUrl(sliceBlob);

      padsData[targetKey] = {
        wavDataUrl: sliceDataUrl,
        name: `${baseName}-${idx + 1}`,
        start: 0,
        end: sliceLen,
        volume: typeof srcItem.volume === "number" ? srcItem.volume : 1,
        pitch: typeof srcItem.pitch === "number" ? srcItem.pitch : 0,
        pan: 0,
        tone: typeof srcItem.tone === "number" ? srcItem.tone : 0,
        attack: 0.008,
        release: 0.03,
        choke: "1",
        oneShot: true,
        loop: false,
        reverse: false,
      };
    }

    await flushSavePads();
    renderGrid();

    if (actualSlices < numSlices) {
      alert(`Creati ${actualSlices} tagli (spazio esaurito nel BANK ${activeBank}). Tutti impostati su CHOKE 1.`);
    }
  } finally {
    btnEl.textContent = origLabel;
    btnEl.disabled = false;
  }
}

chop4BtnEl.addEventListener("click", () => performAutoChop(4, chop4BtnEl));
chop8BtnEl.addEventListener("click", () => performAutoChop(8, chop8BtnEl));

// RESAMPLE INTERNO
resampleBtnEl.addEventListener("click", async () => {
  if (!isResamplingToPad) {
    if (!selectedKey) {
      alert("Seleziona prima un pad su cui salvare il Resample.");
      return;
    }
    if (window.GirloniAudio.isMasterRecording()) {
      alert("Ferma prima la registrazione REC BRANO in alto.");
      return;
    }

    resampleTargetKey = selectedKey;
    isResamplingToPad = true;
    window.GirloniAudio.startMasterRecording();
    resampleBtnEl.classList.add("is-recording");
    resampleBtnEl.textContent = `■ STOP RESAMPLE (${resampleTargetKey})`;
  } else {
    isResamplingToPad = false;
    resampleBtnEl.classList.remove("is-recording");
    resampleBtnEl.textContent = "● RESAMPLE SU PAD";

    const wavBlob = window.GirloniAudio.stopMasterRecording();
    const target = resampleTargetKey;
    resampleTargetKey = null;

    if (wavBlob && target) {
      const dataUrl = await blobToDataUrl(wavBlob);
      await assignAudioDataUrl(target, dataUrl, `RES-${target}`);
    }
  }
});

// ESPORTA BRANO LIVE (.WAV)
function formatRecTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

recOutBtnEl.addEventListener("click", () => {
  if (isResamplingToPad) {
    alert("Ferma prima il RESAMPLE su pad.");
    return;
  }

  if (!window.GirloniAudio.isMasterRecording()) {
    window.GirloniAudio.startMasterRecording();
    masterRecStartMs = Date.now();
    recOutBtnEl.classList.add("is-recording");
    recOutBtnEl.textContent = "■ REC 0:00";
    masterRecTimer = setInterval(() => {
      recOutBtnEl.textContent = `■ REC ${formatRecTime(Date.now() - masterRecStartMs)}`;
    }, 250);
  } else {
    if (masterRecTimer) {
      clearInterval(masterRecTimer);
      masterRecTimer = null;
    }
    recOutBtnEl.classList.remove("is-recording");
    recOutBtnEl.textContent = "● REC BRANO";

    const wavBlob = window.GirloniAudio.stopMasterRecording();
    if (wavBlob) {
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement("a");
      const now = new Date();
      const stamp = `${now.toISOString().slice(0, 10)}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
      const baseSlug = sanitizeFileName(currentProjectName);
      a.href = url;
      a.download = `${baseSlug}-${stamp}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
  }
});

// SALVA / CARICA PROGETTO (.JSON)
exportKitBtnEl.addEventListener("click", () => {
  const entered = prompt("Nome del progetto da salvare:", currentProjectName);
  if (entered === null) return;
  const cleanTitle = entered.trim() || "Nuovo Progetto";
  currentProjectName = cleanTitle;
  updateProjectBadge();

  const payload = {
    app: "GIRLONI'S SOUND",
    version: 4,
    projectName: currentProjectName,
    exportedAt: new Date().toISOString(),
    pads: padsData,
    seq: seqState,
  };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${sanitizeFileName(currentProjectName)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

importKitBtnEl.addEventListener("click", () => {
  kitFileInputEl.click();
});

kitFileInputEl.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed || typeof parsed.pads !== "object") {
        alert("File progetto non valido.");
        return;
      }

      window.GirloniAudio.stopAll();
      stopSequencer();
      stopPlayheadLoop();
      resetAllFxUi();
      window.GirloniAudio.clearCache();

      padsData = parsed.pads || {};
      seqState = window.GirloniStorage.normalizeSeq(parsed.seq);
      currentProjectName =
        parsed.projectName || file.name.replace(/\.json$/i, "") || "Progetto Caricato";

      await flushSavePads();
      await window.GirloniStorage.saveSeq(seqState);

      selectedKey = Object.keys(padsData)[0] || "A1";
      isKeysMode = false;
      updatePadModesUi();
      updateProjectBadge();
      updateSeqUi();
      await syncEditor();
      renderGrid();
      alert(`Progetto "${currentProjectName}" caricato!`);
    } catch (err) {
      alert("Errore durante il caricamento del progetto.");
    }
  };
  reader.readAsText(file);
  kitFileInputEl.value = "";
});

// MODALITÀ PAD: SELECT / MIC REC / KEYS
function updatePadModesUi() {
  selectModeBtnEl.classList.toggle("is-on-amber", isSelectMode);
  overwriteModeBtnEl.classList.toggle("is-on-red", isOverwriteMode);
  keysModeBtnEl.classList.toggle("is-on-violet", isKeysMode);
  keysScaleBtnEl.style.display = isKeysMode ? "inline-block" : "none";
  keysScaleBtnEl.textContent = keysScale === "penta" ? "PENTA" : "CROM";

  padsPanelEl.classList.toggle("select-mode-active", isSelectMode);
  padsPanelEl.classList.toggle("overwrite-mode-active", isOverwriteMode);
  padsPanelEl.classList.toggle("keys-mode-active", isKeysMode);

  if (isSelectMode) {
    modeBannerEl.style.display = "block";
    modeBannerEl.className = "mode-banner amber";
    modeBannerEl.textContent = "MODALITÀ SELECT — Clicca un pad per modificarlo in silenzio";
  } else if (isOverwriteMode) {
    modeBannerEl.style.display = "block";
    modeBannerEl.className = "mode-banner red";
    modeBannerEl.textContent = "MIC REC ATTIVO — Tieni premuto qualsiasi pad per riregistrarlo";
  } else if (isKeysMode) {
    const padLabel = selectedKey && padsData[selectedKey] ? padsData[selectedKey].name || selectedKey : "Nessun pad";
    modeBannerEl.style.display = "block";
    modeBannerEl.className = "mode-banner violet";
    modeBannerEl.textContent = `TASTIERA KEYS (${keysScale === "penta" ? "Pentatonica" : "Cromatica"}) — Suono: ${padLabel}`;
  } else {
    modeBannerEl.style.display = "none";
  }
}

selectModeBtnEl.addEventListener("click", () => {
  isSelectMode = !isSelectMode;
  if (isSelectMode) {
    isOverwriteMode = false;
    isKeysMode = false;
  }
  updatePadModesUi();
  renderGrid();
});

overwriteModeBtnEl.addEventListener("click", () => {
  isOverwriteMode = !isOverwriteMode;
  if (isOverwriteMode) {
    isSelectMode = false;
    isKeysMode = false;
  }
  updatePadModesUi();
  renderGrid();
});

keysModeBtnEl.addEventListener("click", () => {
  if (!isKeysMode && (!selectedKey || !padsData[selectedKey])) {
    alert("Seleziona prima un pad con un suono da suonare sulla tastiera KEYS.");
    return;
  }
  isKeysMode = !isKeysMode;
  if (isKeysMode) {
    isSelectMode = false;
    isOverwriteMode = false;
  }
  updatePadModesUi();
  renderGrid();
});

keysScaleBtnEl.addEventListener("click", () => {
  keysScale = keysScale === "penta" ? "chrom" : "penta";
  updatePadModesUi();
  renderGrid();
});

// RENAME PAD
async function commitPadRename() {
  if (!selectedKey || !padsData[selectedKey]) return;
  const trimmed = padNameInputEl.value.trim().slice(0, 16);
  const finalName = trimmed || selectedKey;
  padsData[selectedKey].name = finalName;
  padNameInputEl.value = finalName;
  vuPadNameEl.textContent = finalName;
  await flushSavePads();
  renderGrid();
}

padNameInputEl.addEventListener("blur", commitPadRename);
padNameInputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") padNameInputEl.blur();
});

// VISUAL HELPERS FOR PAD CTRL FADERS
function setVolFaderVisual(val) {
  const pct = Math.max(0, Math.min(100, (val / 1.5) * 100));
  volFaderFillEl.style.height = `${pct}%`;
  volFaderThumbEl.style.bottom = `${pct}%`;
  volValEl.textContent = `${Math.round(val * 100)}%`;

  if (selectedKey && !isKeysMode) {
    const padFill = document.querySelector(`[data-pad-key="${selectedKey}"] .pad-vol-fill`);
    if (padFill) padFill.style.width = `${pct}%`;
  }
}

function setPitchFaderVisual(semitones) {
  const pct = Math.max(0, Math.min(100, ((semitones + 12) / 24) * 100));
  pitchFaderFillEl.style.height = `${pct}%`;
  pitchFaderThumbEl.style.bottom = `${pct}%`;
  const rounded = Math.round(semitones * 10) / 10;
  pitchValEl.textContent = `${rounded > 0 ? "+" : ""}${rounded} st`;
}

function setPanFaderVisual(pan) {
  const pct = Math.max(0, Math.min(100, ((pan + 1) / 2) * 100));
  panFaderFillEl.style.height = `${pct}%`;
  panFaderThumbEl.style.bottom = `${pct}%`;
  const p = Math.round(pan * 100);
  if (Math.abs(p) < 4) panValEl.textContent = "C";
  else panValEl.textContent = p < 0 ? `${Math.abs(p)}L` : `${p}R`;
}

function setToneFaderVisual(tone) {
  const pct = Math.max(0, Math.min(100, ((tone + 1) / 2) * 100));
  toneFaderFillEl.style.height = `${pct}%`;
  toneFaderThumbEl.style.bottom = `${pct}%`;
  const t = Math.round(tone * 100);
  if (Math.abs(t) < 4) toneValEl.textContent = "0";
  else toneValEl.textContent = t < 0 ? `LP ${Math.abs(t)}` : `HP ${t}`;
}

function bindVerticalFader(trackEl, { onChange, onRelease, onDoubleClick }) {
  const min = parseFloat(trackEl.dataset.min || "0");
  const max = parseFloat(trackEl.dataset.max || "1");
  let dragging = false;

  const calcValueFromEvent = (e) => {
    const rect = trackEl.getBoundingClientRect();
    const ratio = 1 - (e.clientY - rect.top) / rect.height;
    const clamped = Math.max(0, Math.min(1, ratio));
    return min + clamped * (max - min);
  };

  trackEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    dragging = true;
    trackEl.setPointerCapture(e.pointerId);
    onChange(calcValueFromEvent(e));
  });

  trackEl.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    onChange(calcValueFromEvent(e));
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    if (trackEl.hasPointerCapture(e.pointerId)) {
      trackEl.releasePointerCapture(e.pointerId);
    }
    if (onRelease) onRelease();
  };

  trackEl.addEventListener("pointerup", endDrag);
  trackEl.addEventListener("pointercancel", endDrag);

  if (onDoubleClick) {
    trackEl.addEventListener("dblclick", onDoubleClick);
  }
}

async function resetSelectedVol() {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].volume = 1;
  setVolFaderVisual(1);
  window.GirloniAudio.setPadVolume(selectedKey, 1);
  await flushSavePads();
}

async function resetSelectedPitch() {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].pitch = 0;
  setPitchFaderVisual(0);
  window.GirloniAudio.setPadPitch(selectedKey, 0);
  await flushSavePads();
}

async function resetSelectedPan() {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].pan = 0;
  setPanFaderVisual(0);
  window.GirloniAudio.setPadPan(selectedKey, 0);
  await flushSavePads();
}

async function resetSelectedTone() {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].tone = 0;
  setToneFaderVisual(0);
  window.GirloniAudio.setPadTone(selectedKey, 0);
  await flushSavePads();
}

resetVolBtnEl.addEventListener("click", resetSelectedVol);
resetPitchBtnEl.addEventListener("click", resetSelectedPitch);
resetPanBtnEl.addEventListener("click", resetSelectedPan);
resetToneBtnEl.addEventListener("click", resetSelectedTone);

bindVerticalFader(volFaderTrackEl, {
  onChange: (val) => {
    if (!selectedKey || !padsData[selectedKey]) return;
    const rounded = Math.round(val * 100) / 100;
    padsData[selectedKey].volume = rounded;
    setVolFaderVisual(rounded);
    window.GirloniAudio.setPadVolume(selectedKey, rounded);
  },
  onRelease: () => scheduleSavePads(150),
  onDoubleClick: resetSelectedVol,
});

bindVerticalFader(pitchFaderTrackEl, {
  onChange: (val) => {
    if (!selectedKey || !padsData[selectedKey]) return;
    const snapped = Math.round(val * 2) / 2;
    padsData[selectedKey].pitch = snapped;
    setPitchFaderVisual(snapped);
    window.GirloniAudio.setPadPitch(selectedKey, snapped);
  },
  onRelease: () => scheduleSavePads(150),
  onDoubleClick: resetSelectedPitch,
});

bindVerticalFader(panFaderTrackEl, {
  onChange: (val) => {
    if (!selectedKey || !padsData[selectedKey]) return;
    const rounded = Math.round(val * 100) / 100;
    padsData[selectedKey].pan = rounded;
    setPanFaderVisual(rounded);
    window.GirloniAudio.setPadPan(selectedKey, rounded);
  },
  onRelease: () => scheduleSavePads(150),
  onDoubleClick: resetSelectedPan,
});

bindVerticalFader(toneFaderTrackEl, {
  onChange: (val) => {
    if (!selectedKey || !padsData[selectedKey]) return;
    const rounded = Math.round(val * 100) / 100;
    padsData[selectedKey].tone = rounded;
    setToneFaderVisual(rounded);
    window.GirloniAudio.setPadTone(selectedKey, rounded);
  },
  onRelease: () => scheduleSavePads(150),
  onDoubleClick: resetSelectedTone,
});

atkRangeEl.addEventListener("input", () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(atkRangeEl.value);
  padsData[selectedKey].attack = val;
  atkValEl.textContent = `${Math.round(val * 1000)}ms`;
  scheduleSavePads(250);
});

relRangeEl.addEventListener("input", () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(relRangeEl.value);
  padsData[selectedKey].release = val;
  relValEl.textContent = `${Math.round(val * 1000)}ms`;
  scheduleSavePads(250);
});

resetAtkBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].attack = 0.005;
  atkRangeEl.value = 0.005;
  atkValEl.textContent = "5ms";
  await flushSavePads();
});

resetRelBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].release = 0.03;
  relRangeEl.value = 0.03;
  relValEl.textContent = "30ms";
  await flushSavePads();
});

chokeButtonsEl.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-choke]");
  if (!btn || !selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].choke = btn.dataset.choke;
  await flushSavePads();
  updateToggleButtonsUi();
  renderGrid();
});

oneShotBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const current = padsData[selectedKey].oneShot !== false;
  padsData[selectedKey].oneShot = !current;
  await flushSavePads();
  updateToggleButtonsUi();
});

// PERFORM FX VERTICAL FADERS (8 FX)
function updateFxVisual(fxName, val) {
  const pct = Math.max(0, Math.min(100, Math.round(val * 100)));
  const valId = `fxVal${fxName.charAt(0).toUpperCase() + fxName.slice(1)}`;
  const valEl = document.getElementById(valId);
  if (valEl) valEl.textContent = `${pct}%`;

  const card = document.querySelector(`[data-fx-card="${fxName}"]`);
  if (card) {
    card.classList.toggle("fx-active", val > 0.01);
    const fill = card.querySelector(".vfader-fill");
    const thumb = card.querySelector(".vfader-thumb");
    if (fill) fill.style.height = `${pct}%`;
    if (thumb) thumb.style.bottom = `${pct}%`;
  }
}

function resetAllFxUi() {
  window.GirloniAudio.resetAllFx();
  ALL_FX_NAMES.forEach((fx) => updateFxVisual(fx, 0));
}

document.querySelectorAll('[data-vfader="fx"]').forEach((trackEl) => {
  const fxName = trackEl.dataset.fx;
  bindVerticalFader(trackEl, {
    onChange: (val) => {
      window.GirloniAudio.setPerformFx(fxName, val);
      updateFxVisual(fxName, val);
    },
    onRelease: () => {
      if (!isFxHold) {
        window.GirloniAudio.setPerformFx(fxName, 0);
        updateFxVisual(fxName, 0);
      }
    },
    onDoubleClick: () => {
      window.GirloniAudio.setPerformFx(fxName, 0);
      updateFxVisual(fxName, 0);
    },
  });
});

if (holdFxBtnEl) {
  holdFxBtnEl.addEventListener("click", () => {
    isFxHold = !isFxHold;
    holdFxBtnEl.textContent = `HOLD: ${isFxHold ? "ON" : "OFF"}`;
    holdFxBtnEl.classList.toggle("is-on-violet", isFxHold);
  });
}

if (resetFxBtnEl) {
  resetFxBtnEl.addEventListener("click", () => {
    resetAllFxUi();
  });
}

// PLAYHEAD & WAVEFORM
function startPlayheadLoop() {
  if (playheadRaf) return;
  const tick = () => {
    if (!selectedKey || !currentSelectedBuffer || !padsData[selectedKey]) {
      playheadRaf = null;
