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
let keysScale = "penta";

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

// Tracciamento multi-touch per i pad (pointerId -> { padNum, btnEl })
const activePadPointers = new Map();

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
const workspaceEl = document.getElementById("workspace");
const projectMenuBtnEl = document.getElementById("projectMenuBtn");
const projectDropdownEl = document.getElementById("projectDropdown");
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

// MENU PROGETTO DROPDOWN
function closeProjectMenu() {
  projectDropdownEl.style.display = "none";
  projectMenuBtnEl.setAttribute("aria-expanded", "false");
}

projectMenuBtnEl.addEventListener("click", (e) => {
  e.stopPropagation();
  const isOpen = projectDropdownEl.style.display === "flex";
  projectDropdownEl.style.display = isOpen ? "none" : "flex";
  projectMenuBtnEl.setAttribute("aria-expanded", String(!isOpen));
});

document.addEventListener("pointerdown", (e) => {
  if (
    projectDropdownEl.style.display === "flex" &&
    !projectDropdownEl.contains(e.target) &&
    !projectMenuBtnEl.contains(e.target)
  ) {
    closeProjectMenu();
  }
});

function updateProjectBadge() {
  if (projectBadgeEl) {
    projectBadgeEl.textContent = currentProjectName;
  }
}

// 16-STEP LED BAR NUMERATA (1..16)
const stepLedEls = [];
function initSeqLedBar() {
  seqLedBarEl.innerHTML = "";
  for (let i = 0; i < 16; i++) {
    const el = document.createElement("div");
    el.className = `step-led ${i % 4 === 0 ? "beat-start" : ""}`;
    el.textContent = String(i + 1);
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

// VU METER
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
  closeProjectMenu();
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
  } catch (err) {
    alert("Errore durante il reset del progetto.");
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
  closeProjectMenu();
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
  closeProjectMenu();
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
  keysScaleBtnEl.style.display = isKeysMode ? "inline-flex" : "none";
  keysScaleBtnEl.textContent = keysScale === "penta" ? "PENTA" : "CROM";

  padsPanelEl.classList.toggle("select-mode-active", isSelectMode);
  padsPanelEl.classList.toggle("overwrite-mode-active", isOverwriteMode);
  padsPanelEl.classList.toggle("keys-mode-active", isKeysMode);

  if (isSelectMode) {
    modeBannerEl.style.display = "block";
    modeBannerEl.className = "mode-banner amber";
    modeBannerEl.textContent = "SELECT ATTIVO — Tocca un pad per modificarlo in silenzio";
  } else if (isOverwriteMode) {
    modeBannerEl.style.display = "block";
    modeBannerEl.className = "mode-banner red";
    modeBannerEl.textContent = "MIC REC ATTIVO — Tieni premuto qualsiasi pad per riregistrarlo";
  } else if (isKeysMode) {
    const padLabel = selectedKey && padsData[selectedKey] ? padsData[selectedKey].name || selectedKey : "Nessun pad";
    modeBannerEl.style.display = "block";
    modeBannerEl.className = "mode-banner violet";
    modeBannerEl.textContent = `KEYS (${keysScale === "penta" ? "Pentatonica" : "Cromatica"}) — ${padLabel}`;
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

// MULTI-TOUCH POINTER EVENTS PER FADER VERTICALI (ogni dito aggancia il suo fader)
function bindVerticalFader(trackEl, { onChange, onRelease }) {
  const min = parseFloat(trackEl.dataset.min || "0");
  const max = parseFloat(trackEl.dataset.max || "1");
  let activePointerId = null;

  const calcValueFromEvent = (e) => {
    const rect = trackEl.getBoundingClientRect();
    const ratio = 1 - (e.clientY - rect.top) / rect.height;
    const clamped = Math.max(0, Math.min(1, ratio));
    return min + clamped * (max - min);
  };

  trackEl.addEventListener("pointerdown", (e) => {
    if (activePointerId !== null) return;
    e.preventDefault();
    activePointerId = e.pointerId;
    trackEl.setPointerCapture(e.pointerId);
    onChange(calcValueFromEvent(e));
  });

  trackEl.addEventListener("pointermove", (e) => {
    if (e.pointerId !== activePointerId) return;
    onChange(calcValueFromEvent(e));
  });

  const endDrag = (e) => {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    if (trackEl.hasPointerCapture(e.pointerId)) {
      trackEl.releasePointerCapture(e.pointerId);
    }
    if (onRelease) onRelease();
  };

  trackEl.addEventListener("pointerup", endDrag);
  trackEl.addEventListener("pointercancel", endDrag);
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

// PERFORM FX VERTICAL FADERS (8 FX multi-touch)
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
      return;
    }

    const item = padsData[selectedKey];
    const start = item.start ?? 0;
    const end = item.end ?? currentSelectedBuffer.duration;
    const playheadSec = window.GirloniAudio.getPadPlayhead(selectedKey);

    drawWaveform(currentSelectedBuffer, start, end, playheadSec);

    if (playheadSec !== null) {
      playheadRaf = requestAnimationFrame(tick);
    } else {
      playheadRaf = null;
    }
  };
  playheadRaf = requestAnimationFrame(tick);
}

function stopPlayheadLoop() {
  if (playheadRaf) {
    cancelAnimationFrame(playheadRaf);
    playheadRaf = null;
  }
}

function drawWaveform(buffer, startSec = 0, endSec = 0, playheadSec = null) {
  const ctx = waveCanvasEl.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const width = waveCanvasEl.clientWidth || 400;
  const height = waveCanvasEl.clientHeight || 180;

  waveCanvasEl.width = Math.floor(width * dpr);
  waveCanvasEl.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#080a10";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  if (!buffer) return;

  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / width));
  const mid = height / 2;

  const startX = buffer.duration > 0 ? (startSec / buffer.duration) * width : 0;
  const endX = buffer.duration > 0 ? (endSec / buffer.duration) * width : width;
  const playX =
    playheadSec !== null && buffer.duration > 0
      ? (playheadSec / buffer.duration) * width
      : null;

  if (playX !== null && playX > startX) {
    ctx.fillStyle = "rgba(34, 211, 238, 0.12)";
    ctx.fillRect(startX, 0, Math.min(endX, playX) - startX, height);
  }

  for (let x = 0; x < width; x++) {
    let min = 1.0;
    let max = -1.0;
    const base = x * step;
    for (let j = 0; j < step && base + j < data.length; j++) {
      const v = data[base + j];
      if (v < min) min = v;
      if (v > max) max = v;
    }

    const isLit = playX !== null && x >= startX && x <= playX;
    ctx.strokeStyle = isLit ? "#22d3ee" : "#fb923c";
    ctx.lineWidth = isLit ? 1.8 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, mid + min * mid * 0.88);
    ctx.lineTo(x, mid + max * mid * 0.88);
    ctx.stroke();
  }

  if (buffer.duration > 0) {
    ctx.fillStyle = "rgba(8, 10, 16, 0.68)";
    ctx.fillRect(0, 0, Math.max(0, startX), height);
    ctx.fillRect(Math.min(width, endX), 0, Math.max(0, width - endX), height);

    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX, height);
    ctx.moveTo(endX, 0);
    ctx.lineTo(endX, height);
    ctx.stroke();

    if (playX !== null) {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, height);
      ctx.stroke();
      ctx.restore();
    }
  }
}

async function playSample(key, { recordToSeq = false, pitchOffset = 0, isMelodicKey = false, padEl = null } = {}) {
  const item = padsData[key];
  if (!item || !item.wavDataUrl) return;

  const targetEl = padEl || (!isKeysMode ? document.querySelector(`[data-pad-key="${key}"]`) : null);

  const started = await window.GirloniAudio.playPad(
    key,
    item,
    () => {
      if (targetEl) targetEl.classList.remove("playing");
      if (selectedKey === key && currentSelectedBuffer && padsData[key]) {
        drawWaveform(
          currentSelectedBuffer,
          padsData[key].start ?? 0,
          padsData[key].end ?? currentSelectedBuffer.duration,
          null
        );
      }
    },
    { pitchOffset, isMelodicKey }
  );

  if (targetEl) {
    targetEl.classList.toggle("playing", started);
  }

  if (started && selectedKey === key) {
    startPlayheadLoop();
  }

  if (started && recordToSeq && isSeqPlaying && isSeqRecording) {
    const pat = getActivePattern();
    const totalSteps = pat.bars * 16;
    const stepDur = (60 / seqState.bpm) / 4;
    const loopDur = totalSteps * stepDur;
    const elapsed = (window.GirloniAudio.getCurrentTime() - seqLoopStartTime) % loopDur;
    const step = Math.floor(elapsed / stepDur) % totalSteps;
    const ev = { step, key };
    if (isMelodicKey) ev.pitchOffset = pitchOffset;
    pat.events.push(ev);
    scheduleSaveSeq(250);
    updateSeqUi();
  }
}

async function assignAudioDataUrl(key, dataUrl, customName = null) {
  window.GirloniAudio.ensureContext();
  window.GirloniAudio.stopPad(key);

  const buf = await window.GirloniAudio.getAudioBuffer(key, dataUrl, false);
  padsData[key] = {
    wavDataUrl: dataUrl,
    name: customName || key,
    start: 0,
    end: buf.duration,
    volume: 1,
    pitch: 0,
    pan: 0,
    tone: 0,
    attack: 0.005,
    release: 0.03,
    choke: "off",
    oneShot: true,
    loop: false,
    reverse: false,
  };
  await flushSavePads();
  selectedKey = key;
  await syncEditor();
  renderGrid();
}

async function startMicRecording(key) {
  try {
    if (!mediaStream) {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    window.GirloniAudio.stopPad(key);
    recChunks = [];
    mediaRecorder = new MediaRecorder(mediaStream);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) recChunks.push(e.data);
    };
    mediaRecorder.onstop = async () => {
      const blob = new Blob(recChunks, { type: mediaRecorder.mimeType || "audio/webm" });
      const dataUrl = await blobToDataUrl(blob);
      await assignAudioDataUrl(key, dataUrl, key);
    };

    mediaRecorder.start();
    isRecording = true;
    const el = document.querySelector(`[data-pad-key="${key}"]`);
    if (el) el.classList.add("recording");
  } catch (err) {
    alert("Impossibile accedere al microfono. Controlla i permessi del browser.");
    recordingKey = null;
    isRecording = false;
  }
}

function stopMicRecording(key) {
  if (mediaRecorder && mediaRecorder.state !== "inactive") {
    mediaRecorder.stop();
  }
  const el = document.querySelector(`[data-pad-key="${key}"]`);
  if (el) el.classList.remove("recording");
  isRecording = false;
  recordingKey = null;
}

function handlePressStart(padNum, btnEl = null) {
  window.GirloniAudio.ensureContext();

  if (isKeysMode) {
    if (!selectedKey || !padsData[selectedKey]) return;
    const offsets = keysScale === "penta" ? PENTA_OFFSETS : CHROM_OFFSETS;
    const pitchOffset = offsets[padNum - 1] ?? 0;
    playSample(selectedKey, {
      recordToSeq: true,
      pitchOffset,
      isMelodicKey: true,
      padEl: btnEl,
    });
    return;
  }

  const key = `${activeBank}${padNum}`;
  selectedKey = key;
  updateSelectedPadHighlight();

  if (isSelectMode) {
    syncEditor();
    return;
  }

  if (isOverwriteMode) {
    if (!recordingKey) {
      recordingKey = key;
      pressTimer = setTimeout(() => {
        startMicRecording(key);
      }, LONG_PRESS_MS);
    }
    syncEditor();
    return;
  }

  if (padsData[key]) {
    playSample(key, { recordToSeq: true, padEl: btnEl });
  } else if (!recordingKey) {
    recordingKey = key;
    pressTimer = setTimeout(() => {
      startMicRecording(key);
    }, LONG_PRESS_MS);
  }

  syncEditor();
}

function handlePressEnd(padNum) {
  if (isKeysMode) {
    const item = selectedKey ? padsData[selectedKey] : null;
    if (item && item.oneShot === false && window.GirloniAudio.isPlaying(selectedKey)) {
      window.GirloniAudio.releasePad(selectedKey, typeof item.release === "number" ? item.release : 0.05);
    }
    return;
  }

  const key = `${activeBank}${padNum}`;
  if (pressTimer) {
    clearTimeout(pressTimer);
    pressTimer = null;
  }
  if (recordingKey === key && isRecording) {
    stopMicRecording(key);
  } else if (recordingKey === key) {
    recordingKey = null;
  }

  const item = padsData[key];
  if (!isOverwriteMode && item && item.oneShot === false && !item.loop && window.GirloniAudio.isPlaying(key)) {
    window.GirloniAudio.releasePad(key, typeof item.release === "number" ? item.release : 0.05);
  }
}

function updateToggleButtonsUi() {
  const item = selectedKey ? padsData[selectedKey] : null;
  const loopOn = Boolean(item?.loop);
  const revOn = Boolean(item?.reverse);
  const oneShotOn = item ? item.oneShot !== false : true;
  const chokeVal = item?.choke || "off";

  loopBtnEl.classList.toggle("is-on-cyan", loopOn);
  loopBtnEl.setAttribute("aria-pressed", String(loopOn));

  revBtnEl.classList.toggle("is-on-violet", revOn);
  revBtnEl.setAttribute("aria-pressed", String(revOn));

  oneShotBtnEl.classList.toggle("is-on-cyan", oneShotOn);
  oneShotBtnEl.setAttribute("aria-pressed", String(oneShotOn));

  chokeButtonsEl.querySelectorAll("[data-choke]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.choke === String(chokeVal));
  });
}

async function syncEditor() {
  const targetKey = selectedKey;
  updateToggleButtonsUi();
  stopPlayheadLoop();

  if (!targetKey || !padsData[targetKey]) {
    currentSelectedBuffer = null;
    padNameInputEl.value = "";
    padNameInputEl.placeholder = targetKey ? `PAD ${targetKey} (vuoto)` : "Seleziona un pad";
    padNameInputEl.disabled = true;
    padDurationLabelEl.textContent = "";
    vuPadNameEl.textContent = targetKey || "---";
    startRangeEl.value = 0;
    endRangeEl.value = 1;
    startValEl.textContent = "0.00s";
    endValEl.textContent = "0.00s";
    setVolFaderVisual(1);
    setPitchFaderVisual(0);
    setPanFaderVisual(0);
    setToneFaderVisual(0);
    atkRangeEl.value = 0.005;
    relRangeEl.value = 0.03;
    atkValEl.textContent = "5ms";
    relValEl.textContent = "30ms";
    drawWaveform(null);
    return;
  }

  const item = padsData[targetKey];
  const buf = await window.GirloniAudio.getAudioBuffer(targetKey, item.wavDataUrl, Boolean(item.reverse));
  if (selectedKey !== targetKey) return;

  currentSelectedBuffer = buf;

  const dur = buf.duration;
  const start = item.start ?? 0;
  const end = item.end ?? dur;
  const vol = typeof item.volume === "number" ? item.volume : 1;
  const pitch = typeof item.pitch === "number" ? item.pitch : 0;
  const pan = typeof item.pan === "number" ? item.pan : 0;
  const tone = typeof item.tone === "number" ? item.tone : 0;
  const atk = typeof item.attack === "number" ? item.attack : 0.005;
  const rel = typeof item.release === "number" ? item.release : 0.03;

  padNameInputEl.disabled = false;
  padNameInputEl.value = item.name || targetKey;
  padDurationLabelEl.textContent = `(${dur.toFixed(2)}s)`;
  vuPadNameEl.textContent = item.name || targetKey;
  startRangeEl.max = dur;
  endRangeEl.max = dur;
  startRangeEl.value = start;
  endRangeEl.value = end;
  startValEl.textContent = `${start.toFixed(2)}s`;
  endValEl.textContent = `${end.toFixed(2)}s`;

  setVolFaderVisual(vol);
  setPitchFaderVisual(pitch);
  setPanFaderVisual(pan);
  setToneFaderVisual(tone);

  atkRangeEl.value = atk;
  relRangeEl.value = rel;
  atkValEl.textContent = `${Math.round(atk * 1000)}ms`;
  relValEl.textContent = `${Math.round(rel * 1000)}ms`;

  const playheadSec = window.GirloniAudio.getPadPlayhead(targetKey);
  drawWaveform(buf, start, end, playheadSec);
  if (playheadSec !== null) {
    startPlayheadLoop();
  }
}

loopBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].loop = !padsData[selectedKey].loop;
  if (!padsData[selectedKey].loop) {
    window.GirloniAudio.stopPad(selectedKey);
    const el = document.querySelector(`[data-pad-key="${selectedKey}"]`);
    if (el) el.classList.remove("playing");
  }
  await flushSavePads();
  updateToggleButtonsUi();
  renderGrid();
});

revBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  window.GirloniAudio.stopPad(selectedKey);
  padsData[selectedKey].reverse = !padsData[selectedKey].reverse;
  await flushSavePads();
  await syncEditor();
  renderGrid();
});

startRangeEl.addEventListener("input", () => {
  if (!selectedKey || !padsData[selectedKey] || !currentSelectedBuffer) return;
  const item = padsData[selectedKey];
  const currentEnd = item.end ?? currentSelectedBuffer.duration;
  const maxStart = Math.max(0, currentEnd - MIN_SLICE_GAP);

  let val = parseFloat(startRangeEl.value);
  if (val > maxStart) {
    val = maxStart;
    startRangeEl.value = val;
  }

  item.start = val;
  startValEl.textContent = `${val.toFixed(2)}s`;
  scheduleSavePads(250);
  drawWaveform(currentSelectedBuffer, val, currentEnd, window.GirloniAudio.getPadPlayhead(selectedKey));
});

endRangeEl.addEventListener("input", () => {
  if (!selectedKey || !padsData[selectedKey] || !currentSelectedBuffer) return;
  const item = padsData[selectedKey];
  const currentStart = item.start ?? 0;
  const minEnd = Math.min(currentSelectedBuffer.duration, currentStart + MIN_SLICE_GAP);

  let val = parseFloat(endRangeEl.value);
  if (val < minEnd) {
    val = minEnd;
    endRangeEl.value = val;
  }

  item.end = val;
  endValEl.textContent = `${val.toFixed(2)}s`;
  scheduleSavePads(250);
  drawWaveform(currentSelectedBuffer, currentStart, val, window.GirloniAudio.getPadPlayhead(selectedKey));
});

importBtnEl.addEventListener("click", () => {
  if (!selectedKey) {
    alert("Seleziona prima un pad su cui caricare il file audio o video.");
    return;
  }
  fileInputEl.click();
});

fileInputEl.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file || !selectedKey) return;

  const cleanName = file.name.replace(/\.[^/.]+$/, "").slice(0, 16);
  const isVideo =
    file.type.startsWith("video/") ||
    /\.(mp4|mov|m4v|webm)$/i.test(file.name);

  if (isVideo) {
    const origText = importBtnEl.textContent;
    importBtnEl.textContent = "ESTRAZIONE...";
    importBtnEl.disabled = true;
    try {
      const wavBlob = await window.GirloniAudio.extractAudioWavFromVideoFile(file);
      const dataUrl = await blobToDataUrl(wavBlob);
      await assignAudioDataUrl(selectedKey, dataUrl, cleanName);
    } catch (err) {
      alert("Impossibile estrarre l'audio da questo video. Prova un file più corto o in formato MP4/MOV.");
    } finally {
      importBtnEl.textContent = origText;
      importBtnEl.disabled = false;
    }
  } else {
    const dataUrl = await blobToDataUrl(file);
    await assignAudioDataUrl(selectedKey, dataUrl, cleanName);
  }

  fileInputEl.value = "";
});

clearBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  window.GirloniAudio.stopPad(selectedKey);
  delete padsData[selectedKey];
  if (isKeysMode) {
    isKeysMode = false;
    updatePadModesUi();
  }
  await flushSavePads();
  await syncEditor();
  renderGrid();
});

stopAllBtnEl.addEventListener("click", () => {
  window.GirloniAudio.stopAll();
  stopSequencer();
  stopPlayheadLoop();
  document.querySelectorAll(".pad.playing").forEach((el) => el.classList.remove("playing"));
  if (selectedKey && currentSelectedBuffer && padsData[selectedKey]) {
    drawWaveform(
      currentSelectedBuffer,
      padsData[selectedKey].start ?? 0,
      padsData[selectedKey].end ?? currentSelectedBuffer.duration,
      null
    );
  }
});

// SEQUENCE MULTI-PATTERN (8 PATTERN) & METRONOME
function flashBeatLed(isAccent) {
  if (!beatLedEl) return;
  beatLedEl.classList.remove("flash", "accent");
  void beatLedEl.offsetWidth;
  beatLedEl.classList.add(isAccent ? "accent" : "flash");
  if (beatLedTimeout) clearTimeout(beatLedTimeout);
  beatLedTimeout = setTimeout(() => {
    beatLedEl.classList.remove("flash", "accent");
  }, 110);
}

function switchPattern(index) {
  if (index < 0 || index >= seqState.patterns.length) return;
  seqState.activePattern = index;
  lastTriggeredStep = -1;
  scheduleSaveSeq(250);
  updateSeqUi();
}

function handlePatternStripClick(e) {
  const btn = e.target.closest("[data-pattern]");
  if (!btn) return;
  const idx = parseInt(btn.dataset.pattern, 10);
  switchPattern(idx);
}

seqPatternBtnsEl.addEventListener("click", handlePatternStripClick);
perfPatternBtnsEl.addEventListener("click", handlePatternStripClick);

function updateSeqUi() {
  const pat = getActivePattern();
  bpmRangeEl.value = seqState.bpm;
  barsRangeEl.value = pat.bars;
  bpmValEl.textContent = `${seqState.bpm}`;
  if (topBpmValEl) topBpmValEl.textContent = `${seqState.bpm}`;
  barsValEl.textContent = `${pat.bars} bar`;
  seqEventsLabelEl.textContent = `${pat.events.length}`;

  [seqPatternBtnsEl, perfPatternBtnsEl].forEach((container) => {
    if (!container) return;
    container.querySelectorAll("[data-pattern]").forEach((btn) => {
      const idx = parseInt(btn.dataset.pattern, 10);
      const hasEv = seqState.patterns[idx]?.events.length > 0;
      btn.classList.toggle("active", idx === seqState.activePattern);
      btn.classList.toggle("has-events", hasEv);
    });
  });

  if (metroBtnEl) {
    metroBtnEl.textContent = `METRO: ${isMetroOn ? "ON" : "OFF"}`;
    metroBtnEl.classList.toggle("is-on-violet", isMetroOn);
  }

  [playSeqBtnEl, perfPlayBtnEl].forEach((btn) => {
    if (!btn) return;
    btn.textContent = isSeqPlaying ? "STOP" : "PLAY";
    btn.classList.toggle("is-on-orange", isSeqPlaying);
    btn.classList.toggle("is-on-cyan", !isSeqPlaying);
  });

  recSeqBtnEl.textContent = `REC LOOP: ${isSeqRecording ? "ON" : "OFF"}`;
  recSeqBtnEl.classList.toggle("is-on-red", isSeqRecording);

  if (!isSeqPlaying) {
    updateSeqLedBar(-1);
  }
}

function tickSequencer() {
  if (!isSeqPlaying) return;
  const pat = getActivePattern();
  const totalSteps = pat.bars * 16;
  const stepDur = (60 / seqState.bpm) / 4;
  const loopDur = totalSteps * stepDur;
  const elapsed = (window.GirloniAudio.getCurrentTime() - seqLoopStartTime) % loopDur;
  const currentStep = Math.floor(elapsed / stepDur) % totalSteps;

  seqStepLabelEl.textContent = `${currentStep + 1} / ${totalSteps}`;

  if (currentStep !== lastTriggeredStep) {
    lastTriggeredStep = currentStep;
    updateSeqLedBar(currentStep);

    if (currentStep % 4 === 0) {
      const isAccent = currentStep % 16 === 0;
      flashBeatLed(isAccent);
      if (isMetroOn) {
        window.GirloniAudio.playMetronomeClick(isAccent);
      }
    }

    pat.events
      .filter((ev) => ev.step === currentStep)
      .forEach((ev) => {
        if (padsData[ev.key]) {
          const isMel = typeof ev.pitchOffset === "number";
          playSample(ev.key, {
            recordToSeq: false,
            pitchOffset: isMel ? ev.pitchOffset : 0,
            isMelodicKey: isMel,
          });
        }
      });
  }

  seqTimer = requestAnimationFrame(tickSequencer);
}

function startSequencer() {
  window.GirloniAudio.ensureContext();
  isSeqPlaying = true;
  lastTriggeredStep = -1;
  seqLoopStartTime = window.GirloniAudio.getCurrentTime();
  updateSeqUi();
  tickSequencer();
}

function stopSequencer() {
  isSeqPlaying = false;
  isSeqRecording = false;
  if (seqTimer) {
    cancelAnimationFrame(seqTimer);
    seqTimer = null;
  }
  if (beatLedEl) {
    beatLedEl.classList.remove("flash", "accent");
  }
  seqStepLabelEl.textContent = "-- / --";
  updateSeqUi();
}

function toggleSequencerPlay() {
  if (isSeqPlaying) stopSequencer();
  else startSequencer();
}

if (metroBtnEl) {
  metroBtnEl.addEventListener("click", () => {
    window.GirloniAudio.ensureContext();
    isMetroOn = !isMetroOn;
    updateSeqUi();
  });
}

playSeqBtnEl.addEventListener("click", toggleSequencerPlay);
perfPlayBtnEl.addEventListener("click", toggleSequencerPlay);

recSeqBtnEl.addEventListener("click", () => {
  isSeqRecording = !isSeqRecording;
  if (isSeqRecording && !isSeqPlaying) {
    startSequencer();
  }
  updateSeqUi();
});

clearSeqBtnEl.addEventListener("click", async () => {
  const pat = getActivePattern();
  pat.events = [];
  await window.GirloniStorage.saveSeq(seqState);
  updateSeqUi();
});

bpmRangeEl.addEventListener("input", () => {
  seqState.bpm = parseInt(bpmRangeEl.value, 10);
  scheduleSaveSeq(250);
  updateSeqUi();
});

barsRangeEl.addEventListener("input", () => {
  const pat = getActivePattern();
  pat.bars = parseInt(barsRangeEl.value, 10);
  pat.events = pat.events.filter((ev) => ev.step < pat.bars * 16);
  scheduleSaveSeq(250);
  updateSeqUi();
});

helpBtnEl.addEventListener("click", () => {
  helpModalEl.style.display = "flex";
});

closeHelpBtnEl.addEventListener("click", () => {
  helpModalEl.style.display = "none";
});

helpModalEl.addEventListener("click", (e) => {
  if (e.target === helpModalEl) {
    helpModalEl.style.display = "none";
  }
});

// NAV TABS + LAYOUT DINAMICO (Opzione A: 3 colonne in SAMPLE, 2 colonne ampie in SEQUENCE / PERFORM)
document.querySelector(".nav-tabs").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tab]");
  if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));

  sampleSectionEl.style.display = activeTab === "sample" ? "flex" : "none";
  sequenceSectionEl.style.display = activeTab === "sequence" ? "flex" : "none";
  performSectionEl.style.display = activeTab === "perform" ? "flex" : "none";

  workspaceEl.classList.toggle("layout-two-col", activeTab !== "sample");

  if (activeTab === "sample" && currentSelectedBuffer && selectedKey && padsData[selectedKey]) {
    requestAnimationFrame(() => {
      drawWaveform(
        currentSelectedBuffer,
        padsData[selectedKey].start ?? 0,
        padsData[selectedKey].end ?? currentSelectedBuffer.duration,
        window.GirloniAudio.getPadPlayhead(selectedKey)
      );
    });
  }
});

document.getElementById("bankButtons").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-bank]");
  if (!btn) return;
  activeBank = btn.dataset.bank;
  bankBadgeEl.textContent = `BANK ${activeBank}`;
  document.querySelectorAll(".bank-btn").forEach((b) => b.classList.toggle("active", b === btn));
  renderGrid();
});

// BINDING POINTER EVENTS MULTI-TOUCH PER I PAD
function bindPadPointerEvents(btn, padNum) {
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    btn.classList.add("is-pressed");
    if (btn.setPointerCapture) {
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {}
    }
    activePadPointers.set(e.pointerId, { padNum, btn });
    handlePressStart(padNum, btn);
  });

  const releaseHandler = (e) => {
    const info = activePadPointers.get(e.pointerId);
    if (!info) return;
    activePadPointers.delete(e.pointerId);
    info.btn.classList.remove("is-pressed");
    if (info.btn.hasPointerCapture && info.btn.hasPointerCapture(e.pointerId)) {
      try {
        info.btn.releasePointerCapture(e.pointerId);
      } catch {}
    }
    handlePressEnd(info.padNum);
  };

  btn.addEventListener("pointerup", releaseHandler);
  btn.addEventListener("pointercancel", releaseHandler);
}

function renderGrid() {
  padGridEl.innerHTML = "";
  activePadPointers.clear();

  if (isKeysMode) {
    const offsets = keysScale === "penta" ? PENTA_OFFSETS : CHROM_OFFSETS;
    for (let i = 1; i <= PADS_PER_BANK; i++) {
      const offset = offsets[i - 1] ?? 0;
      const isRoot = offset % 12 === 0;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pad key-pad ${isRoot ? "key-root" : ""}`;
      btn.innerHTML = `
        <div class="pad-top">
          <span class="pad-num">${semitoneToLabel(offset)}</span>
          <span class="led"></span>
        </div>
        <div class="pad-footer">
          <span class="pad-label">${offset === 0 ? "ROOT" : `+${offset} st`}</span>
        </div>
      `;
      bindPadPointerEvents(btn, i);
      padGridEl.appendChild(btn);
    }
    return;
  }

  for (let i = 1; i <= PADS_PER_BANK; i++) {
    const key = `${activeBank}${i}`;
    const item = padsData[key];
    const hasSample = Boolean(item);
    const isPlaying = window.GirloniAudio.isPlaying(key);

    const vol = hasSample && typeof item.volume === "number" ? item.volume : 1;
    const volPct = Math.max(0, Math.min(100, (vol / 1.5) * 100));

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pad ${hasSample ? "loaded" : ""} ${selectedKey === key ? "selected" : ""} ${isPlaying ? "playing" : ""}`;
    btn.dataset.padKey = key;

    const chokeBadge =
      hasSample && item.choke && item.choke !== "off"
        ? `<span class="pad-badge choke-badge">C${item.choke}</span>`
        : "";

    const badgesHtml = hasSample
      ? `<div class="pad-badges">
          ${item.loop ? '<span class="pad-badge loop-badge">LOOP</span>' : ""}
          ${item.reverse ? '<span class="pad-badge rev-badge">REV</span>' : ""}
          ${chokeBadge}
        </div>`
      : "";

    const volBarHtml = hasSample
      ? `<div class="pad-vol-bar"><div class="pad-vol-fill" style="width:${volPct}%;"></div></div>`
      : "";

    btn.innerHTML = `
      <div class="pad-top">
        <span class="pad-num">${i}</span>
        <span class="led"></span>
      </div>
      <div class="pad-footer">
        <span class="pad-label">${hasSample ? (item.name || key) : "Vuoto"}</span>
        ${badgesHtml}
      </div>
      ${volBarHtml}
    `;

    bindPadPointerEvents(btn, i);
    padGridEl.appendChild(btn);
  }
}

window.addEventListener("resize", () => {
  if (activeTab === "sample" && currentSelectedBuffer && selectedKey && padsData[selectedKey]) {
    drawWaveform(
      currentSelectedBuffer,
      padsData[selectedKey].start ?? 0,
      padsData[selectedKey].end ?? currentSelectedBuffer.duration,
      window.GirloniAudio.getPadPlayhead(selectedKey)
    );
  }
});

async function init() {
  initVuMeter();
  initSeqLedBar();
  updatePadModesUi();
  updateProjectBadge();
  padsData = await window.GirloniStorage.loadPads();
  seqState = await window.GirloniStorage.loadSeq();

  if (Object.keys(padsData).length === 0) {
    padsData = await window.GirloniFactoryKit.generateFactoryBankA();
    await flushSavePads();
  }

  selectedKey = Object.keys(padsData)[0] || "A1";
  updateSeqUi();
  renderGrid();
  await syncEditor();
}

init();
