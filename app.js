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

// Struttura dati: { "A1": { wavDataUrl, start, end } }
let padsData = loadFromStorage();
let decodedCache = {}; // Cache in memoria degli AudioBuffer decodificati

const padGridEl = document.getElementById("padGrid");
const bankBadgeEl = document.getElementById("bankBadge");
const selectedLabelEl = document.getElementById("selectedLabel");
const startRangeEl = document.getElementById("startRange");
const endRangeEl = document.getElementById("endRange");
const startValEl = document.getElementById("startVal");
const endValEl = document.getElementById("endVal");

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
        ensureAudioContext();
        const dataUrl = reader.result;
        const tempBuf = await getAudioBuffer(key, dataUrl);
        padsData[key] = {
          wavDataUrl: dataUrl,
          start: 0,
          end: tempBuf.duration,
        };
        delete decodedCache[key];
        saveToStorage();
        selectedKey = key;
        syncEditor();
        renderGrid();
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

function handlePressStart(padNum) {
  ensureAudioContext();
  const key = `${activeBank}${padNum}`;
  selectedKey = key;
  syncEditor();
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
    return;
  }

  ensureAudioContext();
  const item = padsData[selectedKey];
  const buf = await getAudioBuffer(selectedKey, item.wavDataUrl);
  const dur = buf.duration;
  const start = item.start ?? 0;
  const end = item.end ?? dur;

  selectedLabelEl.textContent = `PAD: ${selectedKey} (${dur.toFixed(2)}s)`;
  startRangeEl.max = dur;
  endRangeEl.max = dur;
  startRangeEl.value = start;
  endRangeEl.value = end;
  startValEl.textContent = `${start.toFixed(2)}s`;
  endValEl.textContent = `${end.toFixed(2)}s`;
}

startRangeEl.addEventListener("input", () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(startRangeEl.value);
  padsData[selectedKey].start = val;
  startValEl.textContent = `${val.toFixed(2)}s`;
  saveToStorage();
});

endRangeEl.addEventListener("input", () => {
  if (!selectedKey || !padsData[selectedKey]) return;
  const val = parseFloat(endRangeEl.value);
  padsData[selectedKey].end = val;
  endValEl.textContent = `${val.toFixed(2)}s`;
  saveToStorage();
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
    const hasSample = Boolean(padsData[key]);

    const btn = document.createElement("button");
    btn.className = `pad ${hasSample ? "loaded" : ""} ${selectedKey === key ? "selected" : ""}`;
    btn.dataset.padKey = key;

    btn.innerHTML = `
      <div class="pad-top">
        <span class="pad-num">${i}</span>
        <span class="led"></span>
      </div>
      <span class="pad-label">${hasSample ? key : "VUOTO"}</span>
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
