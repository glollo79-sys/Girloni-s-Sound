const BANKS = ["A", "B", "C", "D"];
const PADS_PER_BANK = 16;
const LONG_PRESS_MS = 300;
const STORAGE_KEY = "girlonis_sound_v1";
const SEQ_KEY = "girlonis_sound_seq_v1";

let audioCtx = null;
let mediaStream = null;
let mediaRecorder = null;
let recChunks = [];
let pressTimer = null;
let recordingKey = null;
let isRecording = false;

let activeBank = "A";
let activeTab = "sample";
let selectedKey = null;

let activeVoices = {};

let seqState = loadSeq();
let isSeqPlaying = false;
let isSeqRecording = false;
let seqLoopStartTime = 0;
let seqTimer = null;
let lastTriggeredStep = -1;

let padsData = loadFromStorage();
let decodedCache = {};

const padGridEl = document.getElementById("padGrid");
const bankBadgeEl = document.getElementById("bankBadge");
const selectedLabelEl = document.getElementById("selectedLabel");
const startRangeEl = document.getElementById("startRange");
const endRangeEl = document.getElementById("endRange");
const startValEl = document.getElementById("startVal");
const endValEl = document.getElementById("endVal");
const waveCanvasEl = document.getElementById("waveCanvas");
const importBtnEl = document.getElementById("importBtn");
const clearBtnEl = document.getElementById("clearBtn");
const loopBtnEl = document.getElementById("loopBtn");
const revBtnEl = document.getElementById("revBtn");
const fileInputEl = document.getElementById("fileInput");

const helpBtnEl = document.getElementById("helpBtn");
const helpModalEl = document.getElementById("helpModal");
const closeHelpBtnEl = document.getElementById("closeHelpBtn");

const sampleSectionEl = document.getElementById("sampleSection");
const sequenceSectionEl = document.getElementById("sequenceSection");
const performSectionEl = document.getElementById("performSection");

const playSeqBtnEl = document.getElementById("playSeqBtn");
const recSeqBtnEl = document.getElementById("recSeqBtn");
const clearSeqBtnEl = document.getElementById("clearSeqBtn");
const bpmRangeEl = document.getElementById("bpmRange");
const barsRangeEl = document.getElementById("barsRange");
const bpmValEl = document.getElementById("bpmVal");
const barsValEl = document.getElementById("barsVal");
const seqStepLabelEl = document.getElementById("seqStepLabel");
const seqEventsLabelEl = document.getElementById("seqEventsLabel");

function loadFromStorage() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(padsData));
  } catch (err) {
    console.warn("Spazio storage pieno o non disponibile:", err);
  }
}

function loadSeq() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEQ_KEY) || "null");
    if (parsed && Array.isArray(parsed.events)) {
      return {
        bpm: parsed.bpm || 120,
        bars: parsed.bars || 2,
        events: parsed.events,
      };
    }
  } catch {}
  return { bpm: 120, bars: 2, events: [] };
}

function saveSeq() {
  try {
    localStorage.setItem(SEQ_KEY, JSON.stringify(seqState));
  } catch {}
}

function ensureAudioContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new Ctx({ latencyHint: "interactive" });
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

function createReversedBuffer(buffer) {
  const reversed = audioCtx.createBuffer(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate
  );
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = reversed.getChannelData(ch);
    for (let i = 0, j = src.length - 1; i < src.length; i++, j--) {
      dst[i] = src[j];
    }
  }
  return reversed;
}

async function getAudioBuffer(key, wavDataUrl, reversed = false) {
  const cacheKey = `${key}_${reversed ? "rev" : "fwd"}`;
  if (decodedCache[cacheKey]) return decodedCache[cacheKey];

  const res = await fetch(wavDataUrl);
  const arrBuf = await res.arrayBuffer();
  const baseBuf = await audioCtx.decodeAudioData(arrBuf);
  const finalBuf = reversed ? createReversedBuffer(baseBuf) : baseBuf;
  decodedCache[cacheKey] = finalBuf;
  return finalBuf;
}

function stopPadVoice(key) {
  const voice = activeVoices[key];
  if (voice) {
    try {
      voice.stop();
    } catch {}
    delete activeVoices[key];
  }
  const el = document.querySelector(`[data-pad-key="${key}"]`);
  if (el) el.classList.remove("playing");
}

async function playSample(key, { recordToSeq = false } = {}) {
  const item = padsData[key];
  if (!item || !item.wavDataUrl) return;
  ensureAudioContext();

  if (item.loop && activeVoices[key]) {
    stopPadVoice(key);
    return;
  }

  const isRev = Boolean(item.reverse);
  const buffer = await getAudioBuffer(key, item.wavDataUrl, isRev);
  const start = Math.max(0, Math.min(item.start ?? 0, buffer.duration));
  const end = Math.max(start + 0.02, Math.min(item.end ?? buffer.duration, buffer.duration));
  const duration = end - start;

  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.loop = Boolean(item.loop);
  if (item.loop) {
    source.loopStart = start;
    source.loopEnd = end;
  }
  source.connect(audioCtx.destination);

  if (item.loop) {
    source.start(0, start);
  } else {
    source.start(0, start, duration);
  }

  activeVoices[key] = source;
  const el = document.querySelector(`[data-pad-key="${key}"]`);
  if (el) el.classList.add("playing");

  if (recordToSeq && isSeqPlaying && isSeqRecording) {
    const totalSteps = seqState.bars * 16;
    const stepDur = (60 / seqState.bpm) / 4;
    const loopDur = totalSteps * stepDur;
    const elapsed = (audioCtx.currentTime - seqLoopStartTime) % loopDur;
    const step = Math.floor(elapsed / stepDur) % totalSteps;
    seqState.events.push({ step, key });
    saveSeq();
    updateSeqUi();
  }

  source.onended = () => {
    delete activeVoices[key];
    if (el) el.classList.remove("playing");
  };
}

function drawWaveform(buffer, startSec = 0, endSec = 0) {
  const ctx = waveCanvasEl.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const width = waveCanvasEl.clientWidth || 300;
  const height = waveCanvasEl.clientHeight || 48;

  waveCanvasEl.width = Math.floor(width * dpr);
  waveCanvasEl.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#090a0f";
  ctx.fillRect(0, 0, width, height);

  if (!buffer) return;

  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / width));
  const mid = height / 2;

  ctx.strokeStyle = "#8b5cf6";
  ctx.lineWidth = 1.5;
  ctx.beginPath();

  for (let x = 0; x < width; x++) {
    let min = 1.0;
    let max = -1.0;
    const base = x * step;
    for (let j = 0; j < step && base + j < data.length; j++) {
      const v = data[base + j];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    ctx.moveTo(x, mid + min * mid * 0.9);
    ctx.lineTo(x, mid + max * mid * 0.9);
  }
  ctx.stroke();

  if (buffer.duration > 0) {
    const startX = (startSec / buffer.duration) * width;
    const endX = (endSec / buffer.duration) * width;

    ctx.fillStyle = "rgba(9, 10, 15, 0.65)";
    ctx.fillRect(0, 0, Math.max(0, startX), height);
    ctx.fillRect(Math.min(width, endX), 0, Math.max(0, width - endX), height);

    ctx.strokeStyle = "#06b6d4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX, height);
    ctx.moveTo(endX, 0);
    ctx.lineTo(endX, height);
    ctx.stroke();
  }
}

async function assignAudioDataUrl(key, dataUrl, customName = null) {
  ensureAudioContext();
  stopPadVoice(key);
  delete decodedCache[`${key}_fwd`];
  delete decodedCache[`${key}_rev`];

  const buf = await getAudioBuffer(key, dataUrl, false);
  padsData[key] = {
    wavDataUrl: dataUrl,
    name: customName || key,
    start: 0,
    end: buf.duration,
    loop: false,
    reverse: false,
  };
  saveToStorage();
  selectedKey = key;
  await syncEditor();
  renderGrid();
}

async function startMicRecording(key) {
  try {
    if (!mediaStream) {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    recChunks = [];
    mediaRecorder = new MediaRecorder(mediaStream);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) recChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recChunks, { type: mediaRecorder.mimeType || "audio/webm" });
      const reader = new FileReader();
      reader.onloadend = async () => {
        await assignAudioDataUrl(key, reader.result, key);
      };
      reader.readAsDataURL(blob);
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

async function handlePressStart(padNum) {
  ensureAudioContext();
  const key = `${activeBank}${padNum}`;
  selectedKey = key;
  await syncEditor();
  renderGrid();

  if (padsData[key]) {
    playSample(key, { recordToSeq: true });
    return;
  }

  if (!recordingKey) {
    recordingKey = key;
    pressTimer = setTimeout(() => {
      startMicRecording(key);
    }, LONG_PRESS_MS);
  }
}

function handlePressEnd(padNum) {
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
}

function updateToggleButtonsUi() {
  const item = selectedKey ? padsData[selectedKey] : null;
  const loopOn = Boolean(item?.loop);
  const revOn = Boolean(item?.reverse);

  loopBtnEl.textContent = `LOOP: ${loopOn ? "ON" : "OFF"}`;
  loopBtnEl.classList.toggle("is-on-cyan", loopOn);

  revBtnEl.textContent = `REV: ${revOn ? "ON" : "OFF"}`;
  revBtnEl.classList.toggle("is-on-violet", revOn);
}

async function syncEditor() {
  updateToggleButtonsUi();

  if (!selectedKey || !padsData[selectedKey]) {
    selectedLabelEl.textContent = selectedKey ? `PAD: ${selectedKey} (vuoto)` : "PAD: nessuno selezionato";
    startRangeEl.value = 0;
    endRangeEl.value = 1;
    startValEl.textContent = "0.00s";
    endValEl.textContent = "0.00s";
    drawWaveform(null);
    return;
  }

  ensureAudioContext();
  const item = padsData[selectedKey];
  const buf = await getAudioBuffer(selectedKey, item.wavDataUrl, Boolean(item.reverse));
  const dur = buf.duration;
  const start = item.start ?? 0;
  const end = item.end ?? dur;

  selectedLabelEl.textContent = `${item.name || selectedKey} (${dur.toFixed(2)}s)`;
  startRangeEl.max = dur;
  endRangeEl.max = dur;
  startRangeEl.value = start;
  endRangeEl.value = end;
  startValEl.textContent = `${start.toFixed(2)}s`;
  endValEl.textContent = `${end.toFixed(2)}s`;
  drawWaveform(buf, start, end);
}

loopBtnEl.addEventListener("click", () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  padsData[selectedKey].loop = !padsData[selectedKey].loop;
  if (!padsData[selectedKey].loop) {
    stopPadVoice(selectedKey);
  }
  saveToStorage();
  updateToggleButtonsUi();
});

revBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  stopPadVoice(selectedKey);
  padsData[selectedKey].reverse = !padsData[selectedKey].reverse;
  saveToStorage();
  await syncEditor();
});

startRangeEl.addEventListener("input", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(startRangeEl.value);
  padsData[selectedKey].start = val;
  startValEl.textContent = `${val.toFixed(2)}s`;
  saveToStorage();
  const buf = await getAudioBuffer(selectedKey, padsData[selectedKey].wavDataUrl, Boolean(padsData[selectedKey].reverse));
  drawWaveform(buf, val, padsData[selectedKey].end ?? buf.duration);
});

endRangeEl.addEventListener("input", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(endRangeEl.value);
  padsData[selectedKey].end = val;
  endValEl.textContent = `${val.toFixed(2)}s`;
  saveToStorage();
  const buf = await getAudioBuffer(selectedKey, padsData[selectedKey].wavDataUrl, Boolean(padsData[selectedKey].reverse));
  drawWaveform(buf, padsData[selectedKey].start ?? 0, val);
});

importBtnEl.addEventListener("click", () => {
  if (!selectedKey) {
    alert("Seleziona prima un pad su cui caricare il file audio.");
    return;
  }
  fileInputEl.click();
});

fileInputEl.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file || !selectedKey) return;
  const reader = new FileReader();
  reader.onloadend = async () => {
    const cleanName = file.name.replace(/\.[^/.]+$/, "").slice(0, 14);
    await assignAudioDataUrl(selectedKey, reader.result, cleanName);
  };
  reader.readAsDataURL(file);
  fileInputEl.value = "";
});

clearBtnEl.addEventListener("click", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  stopPadVoice(selectedKey);
  delete padsData[selectedKey];
  delete decodedCache[`${selectedKey}_fwd`];
  delete decodedCache[`${selectedKey}_rev`];
  saveToStorage();
  await syncEditor();
  renderGrid();
});

function updateSeqUi() {
  bpmRangeEl.value = seqState.bpm;
  barsRangeEl.value = seqState.bars;
  bpmValEl.textContent = `${seqState.bpm}`;
  barsValEl.textContent = `${seqState.bars} bar`;
  seqEventsLabelEl.textContent = `EVENTI: ${seqState.events.length}`;

  playSeqBtnEl.textContent = isSeqPlaying ? "STOP" : "PLAY";
  playSeqBtnEl.classList.toggle("is-on-orange", isSeqPlaying);
  playSeqBtnEl.classList.toggle("is-on-cyan", !isSeqPlaying);

  recSeqBtnEl.textContent = `REC LOOP: ${isSeqRecording ? "ON" : "OFF"}`;
  recSeqBtnEl.classList.toggle("is-on-red", isSeqRecording);
}

function tickSequencer() {
  if (!isSeqPlaying || !audioCtx) return;
  const totalSteps = seqState.bars * 16;
  const stepDur = (60 / seqState.bpm) / 4;
  const loopDur = totalSteps * stepDur;
  const elapsed = (audioCtx.currentTime - seqLoopStartTime) % loopDur;
  const currentStep = Math.floor(elapsed / stepDur) % totalSteps;

  seqStepLabelEl.textContent = `STEP: ${currentStep + 1} / ${totalSteps}`;

  if (currentStep !== lastTriggeredStep) {
    lastTriggeredStep = currentStep;
    seqState.events
      .filter((ev) => ev.step === currentStep)
      .forEach((ev) => {
        if (padsData[ev.key]) {
          playSample(ev.key, { recordToSeq: false });
        }
      });
  }

  seqTimer = requestAnimationFrame(tickSequencer);
}

function startSequencer() {
  ensureAudioContext();
  isSeqPlaying = true;
  lastTriggeredStep = -1;
  seqLoopStartTime = audioCtx.currentTime;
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
  seqStepLabelEl.textContent = "STEP: -- / --";
  updateSeqUi();
}

playSeqBtnEl.addEventListener("click", () => {
  if (isSeqPlaying) stopSequencer();
  else startSequencer();
});

recSeqBtnEl.addEventListener("click", () => {
  isSeqRecording = !isSeqRecording;
  if (isSeqRecording && !isSeqPlaying) {
    startSequencer();
  }
  updateSeqUi();
});

clearSeqBtnEl.addEventListener("click", () => {
  seqState.events = [];
  saveSeq();
  updateSeqUi();
});

bpmRangeEl.addEventListener("input", () => {
  seqState.bpm = parseInt(bpmRangeEl.value, 10);
  saveSeq();
  updateSeqUi();
});

barsRangeEl.addEventListener("input", () => {
  seqState.bars = parseInt(barsRangeEl.value, 10);
  seqState.events = seqState.events.filter((ev) => ev.step < seqState.bars * 16);
  saveSeq();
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

document.querySelector(".bottombar").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tab]");
  if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));

  sampleSectionEl.style.display = activeTab === "sample" ? "flex" : "none";
  sequenceSectionEl.style.display = activeTab === "sequence" ? "flex" : "none";
  performSectionEl.style.display = activeTab === "perform" ? "flex" : "none";
});

document.getElementById("bankButtons").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-bank]");
  if (!btn) return;
  activeBank = btn.dataset.bank;
  bankBadgeEl.textContent = `BANK ${activeBank}`;
  document.querySelectorAll(".bank-btn").forEach((b) => b.classList.toggle("active", b === btn));
  renderGrid();
});

function renderGrid() {
  padGridEl.innerHTML = "";
  for (let i = 1; i <= PADS_PER_BANK; i++) {
    const key = `${activeBank}${i}`;
    const item = padsData[key];
    const hasSample = Boolean(item);

    const btn = document.createElement("button");
    btn.className = `pad ${hasSample ? "loaded" : ""} ${selectedKey === key ? "selected" : ""}`;
    btn.dataset.padKey = key;

    btn.innerHTML = `
      <div class="pad-top">
        <span class="pad-num">${i}</span>
        <span class="led"></span>
      </div>
      <span class="pad-label">${hasSample ? (item.name || key) : "VUOTO"}</span>
    `;

    btn.addEventListener("mousedown", () => handlePressStart(i));
    btn.addEventListener("mouseup", () => handlePressEnd(i));
    btn.addEventListener("mouseleave", () => handlePressEnd(i));
    btn.addEventListener("touchstart", (ev) => {
      ev.preventDefault();
      handlePressStart(i);
    }, { passive: false });
    btn.addEventListener("touchend", () => handlePressEnd(i));

    padGridEl.appendChild(btn);
  }
}

updateSeqUi();
renderGrid();
