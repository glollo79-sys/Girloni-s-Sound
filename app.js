const BANKS = ["A", "B", "C", "D"];
const PADS_PER_BANK = 16;
const LONG_PRESS_MS = 300;
const STORAGE_KEY = "girlonis_sound_v1";

let audioCtx = null;
let mediaStream = null;
let mediaRecorder = null;
let recChunks = [];
let pressTimer = null;
let recordingKey = null;
let isRecording = false;

let activeBank = "A";
let selectedKey = null;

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
const fileInputEl = document.getElementById("fileInput");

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

function ensureAudioContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new Ctx({ latencyHint: "interactive" });
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

async function getAudioBuffer(key, wavDataUrl) {
  if (decodedCache[key]) return decodedCache[key];
  const res = await fetch(wavDataUrl);
  const arrBuf = await res.arrayBuffer();
  const audioBuf = await audioCtx.decodeAudioData(arrBuf);
  decodedCache[key] = audioBuf;
  return audioBuf;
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

async function playSample(key) {
  const item = padsData[key];
  if (!item || !item.wavDataUrl) return;
  ensureAudioContext();

  const buffer = await getAudioBuffer(key, item.wavDataUrl);
  const start = Math.max(0, Math.min(item.start ?? 0, buffer.duration));
  const end = Math.max(start + 0.02, Math.min(item.end ?? buffer.duration, buffer.duration));
  const duration = end - start;

  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(audioCtx.destination);
  source.start(0, start, duration);

  const el = document.querySelector(`[data-pad-key="${key}"]`);
  if (el) el.classList.add("playing");

  source.onended = () => {
    if (el) el.classList.remove("playing");
  };
}

async function assignAudioDataUrl(key, dataUrl, customName = null) {
  ensureAudioContext();
  const buf = await getAudioBuffer(key, dataUrl);
  padsData[key] = {
    wavDataUrl: dataUrl,
    name: customName || key,
    start: 0,
    end: buf.duration,
  };
  delete decodedCache[key];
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
    playSample(key);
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

async function syncEditor() {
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
  const buf = await getAudioBuffer(selectedKey, item.wavDataUrl);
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

startRangeEl.addEventListener("input", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(startRangeEl.value);
  padsData[selectedKey].start = val;
  startValEl.textContent = `${val.toFixed(2)}s`;
  saveToStorage();
  const buf = await getAudioBuffer(selectedKey, padsData[selectedKey].wavDataUrl);
  drawWaveform(buf, val, padsData[selectedKey].end ?? buf.duration);
});

endRangeEl.addEventListener("input", async () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(endRangeEl.value);
  padsData[selectedKey].end = val;
  endValEl.textContent = `${val.toFixed(2)}s`;
  saveToStorage();
  const buf = await getAudioBuffer(selectedKey, padsData[selectedKey].wavDataUrl);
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
  delete padsData[selectedKey];
  delete decodedCache[selectedKey];
  saveToStorage();
  await syncEditor();
  renderGrid();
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

renderGrid();
