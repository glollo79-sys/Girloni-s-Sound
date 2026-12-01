(function () {
  let audioCtx = null;
  let masterGain = null;
  let limiter = null;
  let analyser = null;
  let analyserData = null;

  // Nodi FX Master Bus (PERFORM)
  let lowpassFilter = null;
  let highpassFilter = null;
  let driveDryGain = null;
  let driveWetGain = null;
  let waveShaper = null;
  let driveMixNode = null;
  let delayNode = null;
  let delayFeedbackGain = null;
  let delayWetGain = null;
  let delayDryGain = null;

  // Registratore Master WAV nativo
  let recProcessor = null;
  let recSilentGain = null;
  let isRecordingMaster = false;
  let recLeftChunks = [];
  let recRightChunks = [];
  let recLength = 0;

  const decodedCache = {};
  const activeVoices = {};

  function makeDistortionCurve(amount = 40) {
    const k = typeof amount === "number" ? amount : 40;
    const nSamples = 44100;
    const curve = new Float32Array(nSamples);
    const deg = Math.PI / 180;
    for (let i = 0; i < nSamples; i++) {
      const x = (i * 2) / nSamples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  function ensureContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx({ latencyHint: "interactive" });

      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(0.9, audioCtx.currentTime);

      // 1. Lowpass Filter
      lowpassFilter = audioCtx.createBiquadFilter();
      lowpassFilter.type = "lowpass";
      lowpassFilter.frequency.setValueAtTime(20000, audioCtx.currentTime);
      lowpassFilter.Q.setValueAtTime(1.2, audioCtx.currentTime);

      // 2. Highpass Filter
      highpassFilter = audioCtx.createBiquadFilter();
      highpassFilter.type = "highpass";
      highpassFilter.frequency.setValueAtTime(20, audioCtx.currentTime);
      highpassFilter.Q.setValueAtTime(1.2, audioCtx.currentTime);

      // 3. Drive / Distortion (Dry + Wet)
      driveDryGain = audioCtx.createGain();
      driveDryGain.gain.setValueAtTime(1, audioCtx.currentTime);

      driveWetGain = audioCtx.createGain();
      driveWetGain.gain.setValueAtTime(0, audioCtx.currentTime);

      waveShaper = audioCtx.createWaveShaper();
      waveShaper.curve = makeDistortionCurve(60);
      waveShaper.oversample = "2x";

      driveMixNode = audioCtx.createGain();
      driveMixNode.gain.setValueAtTime(1, audioCtx.currentTime);

      // 4. Delay (Dry + Wet con feedback)
      delayDryGain = audioCtx.createGain();
      delayDryGain.gain.setValueAtTime(1, audioCtx.currentTime);

      delayNode = audioCtx.createDelay(1.0);
      delayNode.delayTime.setValueAtTime(0.28, audioCtx.currentTime);

      delayFeedbackGain = audioCtx.createGain();
      delayFeedbackGain.gain.setValueAtTime(0.35, audioCtx.currentTime);

      delayWetGain = audioCtx.createGain();
      delayWetGain.gain.setValueAtTime(0, audioCtx.currentTime);

      // Limiter finale anti-distorsione
      limiter = audioCtx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-3, audioCtx.currentTime);
      limiter.knee.setValueAtTime(0, audioCtx.currentTime);
      limiter.ratio.setValueAtTime(12, audioCtx.currentTime);
      limiter.attack.setValueAtTime(0.003, audioCtx.currentTime);
      limiter.release.setValueAtTime(0.15, audioCtx.currentTime);

      // Analyser per VU Meter reale
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      analyserData = new Uint8Array(analyser.fftSize);

      // Catena Master Bus
      masterGain.connect(lowpassFilter);
      lowpassFilter.connect(highpassFilter);

      highpassFilter.connect(driveDryGain);
      driveDryGain.connect(driveMixNode);

      highpassFilter.connect(waveShaper);
      waveShaper.connect(driveWetGain);
      driveWetGain.connect(driveMixNode);

      driveMixNode.connect(delayDryGain);
      delayDryGain.connect(limiter);

      driveMixNode.connect(delayNode);
      delayNode.connect(delayFeedbackGain);
      delayFeedbackGain.connect(delayNode);
      delayNode.connect(delayWetGain);
      delayWetGain.connect(limiter);

      limiter.connect(analyser);
      analyser.connect(audioCtx.destination);
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    return audioCtx;
  }

  // Codifica WAV 16-bit stereo PCM
  function encodeWavBlob(leftChunks, rightChunks, totalLength, sampleRate) {
    const mergeChannel = (chunks, len) => {
      const result = new Float32Array(len);
      let offset = 0;
      for (let i = 0; i < chunks.length; i++) {
        result.set(chunks[i], offset);
        offset += chunks[i].length;
      }
      return result;
    };

    const left = mergeChannel(leftChunks, totalLength);
    const right = mergeChannel(rightChunks, totalLength);
    const interleaved = new Float32Array(totalLength * 2);
    for (let i = 0, j = 0; i < totalLength; i++) {
      interleaved[j++] = left[i];
      interleaved[j++] = right[i];
    }

    const buffer = new ArrayBuffer(44 + interleaved.length * 2);
    const view = new DataView(buffer);

    const writeString = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeString(0, "RIFF");
    view.setUint32(4, 36 + interleaved.length * 2, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 2, true); // 2 canali (stereo)
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 4, true); // byte rate
    view.setUint16(32, 4, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    writeString(36, "data");
    view.setUint32(40, interleaved.length * 2, true);

    let offset = 44;
    for (let i = 0; i < interleaved.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, interleaved[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }

    return new Blob([view], { type: "audio/wav" });
  }

  function startMasterRecording() {
    ensureContext();
    if (isRecordingMaster) return;

    recLeftChunks = [];
    recRightChunks = [];
    recLength = 0;
    isRecordingMaster = true;

    recProcessor = audioCtx.createScriptProcessor(4096, 2, 2);
    recSilentGain = audioCtx.createGain();
    recSilentGain.gain.setValueAtTime(0, audioCtx.currentTime);

    recProcessor.onaudioprocess = (e) => {
      if (!isRecordingMaster) return;
      const left = e.inputBuffer.getChannelData(0);
      const right = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : left;
      recLeftChunks.push(new Float32Array(left));
      recRightChunks.push(new Float32Array(right));
      recLength += left.length;
    };

    limiter.connect(recProcessor);
    recProcessor.connect(recSilentGain);
    recSilentGain.connect(audioCtx.destination);
  }

  function stopMasterRecording() {
    if (!isRecordingMaster) return null;
    isRecordingMaster = false;

    try {
      if (recProcessor) {
        limiter.disconnect(recProcessor);
        recProcessor.disconnect();
        recProcessor.onaudioprocess = null;
      }
      if (recSilentGain) {
        recSilentGain.disconnect();
      }
    } catch {}

    recProcessor = null;
    recSilentGain = null;

    if (recLength === 0) return null;
    const blob = encodeWavBlob(recLeftChunks, recRightChunks, recLength, audioCtx.sampleRate);
    recLeftChunks = [];
    recRightChunks = [];
    recLength = 0;
    return blob;
  }

  function isMasterRecording() {
    return isRecordingMaster;
  }

  function getMasterLevel() {
    if (!analyser || !analyserData) return 0;
    analyser.getByteTimeDomainData(analyserData);
    let sumSq = 0;
    for (let i = 0; i < analyserData.length; i++) {
      const norm = (analyserData[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / analyserData.length);
    return Math.min(1, rms * 3.2);
  }

  function setPerformFx(fxName, normalizedValue) {
    ensureContext();
    const v = Math.max(0, Math.min(1, normalizedValue));
    const now = audioCtx.currentTime;

    if (fxName === "lowpass") {
      const freq = 20000 * Math.pow(220 / 20000, v);
      lowpassFilter.frequency.setTargetAtTime(freq, now, 0.015);
      lowpassFilter.Q.setTargetAtTime(1 + v * 5, now, 0.02);
    } else if (fxName === "highpass") {
      const freq = 20 * Math.pow(4200 / 20, v);
      highpassFilter.frequency.setTargetAtTime(freq, now, 0.015);
      highpassFilter.Q.setTargetAtTime(1 + v * 4, now, 0.02);
    } else if (fxName === "delay") {
      delayWetGain.gain.setTargetAtTime(v * 0.75, now, 0.02);
      delayFeedbackGain.gain.setTargetAtTime(0.2 + v * 0.5, now, 0.02);
    } else if (fxName === "drive") {
      driveWetGain.gain.setTargetAtTime(v * 0.85, now, 0.02);
      driveDryGain.gain.setTargetAtTime(1 - v * 0.45, now, 0.02);
    }
  }

  function resetAllFx() {
    setPerformFx("lowpass", 0);
    setPerformFx("highpass", 0);
    setPerformFx("delay", 0);
    setPerformFx("drive", 0);
  }

  function getCurrentTime() {
    ensureContext();
    return audioCtx.currentTime;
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
    ensureContext();
    const cacheKey = `${key}_${reversed ? "rev" : "fwd"}`;
    if (decodedCache[cacheKey]) return decodedCache[cacheKey];

    const res = await fetch(wavDataUrl);
    const arrBuf = await res.arrayBuffer();
    const baseBuf = await audioCtx.decodeAudioData(arrBuf);
    const finalBuf = reversed ? createReversedBuffer(baseBuf) : baseBuf;
    decodedCache[cacheKey] = finalBuf;
    return finalBuf;
  }

  function clearCache(key) {
    delete decodedCache[`${key}_fwd`];
    delete decodedCache[`${key}_rev`];
  }

  function isPlaying(key) {
    return Boolean(activeVoices[key]);
  }

  function getPadPlayhead(key) {
    const voice = activeVoices[key];
    if (!voice || !audioCtx) return null;
    const elapsed = Math.max(0, audioCtx.currentTime - voice.startedAt);
    const span = Math.max(0.02, voice.end - voice.start);
    if (voice.loop) {
      return voice.start + (elapsed % span);
    }
    if (elapsed >= span) return null;
    return voice.start + elapsed;
  }

  function setPadVolume(key, volume) {
    const voice = activeVoices[key];
    if (!voice || !audioCtx) return;
    const now = audioCtx.currentTime;
    voice.gainNode.gain.setTargetAtTime(volume, now, 0.015);
  }

  function playMetronomeClick(isAccent = false) {
    ensureContext();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(isAccent ? 1200 : 800, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(isAccent ? 0.35 : 0.2, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(gain);
    gain.connect(limiter);

    osc.start(now);
    osc.stop(now + 0.05);
  }

  function stopPad(key) {
    const voice = activeVoices[key];
    if (!voice) return;
    try {
      const now = audioCtx.currentTime;
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setValueAtTime(voice.gainNode.gain.value, now);
      voice.gainNode.gain.linearRampToValueAtTime(0, now + 0.015);
      voice.source.stop(now + 0.02);
    } catch {}
    delete activeVoices[key];
  }

  function stopAll() {
    Object.keys(activeVoices).forEach((key) => {
      stopPad(key);
    });
  }

  async function playPad(key, item, onEnded) {
    if (!item || !item.wavDataUrl) return false;
    ensureContext();

    if (item.loop && activeVoices[key]) {
      stopPad(key);
      if (onEnded) onEnded();
      return false;
    }

    const buffer = await getAudioBuffer(key, item.wavDataUrl, Boolean(item.reverse));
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

    const gainNode = audioCtx.createGain();
    const targetVol = typeof item.volume === "number" ? item.volume : 1;
    const now = audioCtx.currentTime;
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(targetVol, now + 0.005);

    source.connect(gainNode);
    gainNode.connect(masterGain);

    if (item.loop) {
      source.start(0, start);
    } else {
      source.start(0, start, duration);
    }

    activeVoices[key] = {
      source,
      gainNode,
      startedAt: now,
      start,
      end,
      loop: Boolean(item.loop),
    };

    source.onended = () => {
      if (activeVoices[key]?.source === source) {
        delete activeVoices[key];
      }
      if (onEnded) onEnded();
    };

    return true;
  }

  window.GirloniAudio = {
    ensureContext,
    getCurrentTime,
    getMasterLevel,
    getAudioBuffer,
    clearCache,
    isPlaying,
    getPadPlayhead,
    setPadVolume,
    setPerformFx,
    resetAllFx,
    playMetronomeClick,
    playPad,
    stopPad,
    stopAll,
    startMasterRecording,
    stopMasterRecording,
    isMasterRecording,
  };
})();
