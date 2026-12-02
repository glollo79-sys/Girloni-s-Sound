(function () {
  let audioCtx = null;
  let masterGain = null;
  let limiter = null;
  let analyser = null;
  let analyserData = null;

  // Nodi FX Master Bus (PERFORM - 8 Effetti)
  let lowpassFilter = null;
  let highpassFilter = null;

  let driveDryGain = null;
  let driveWetGain = null;
  let waveShaper = null;
  let driveMixNode = null;

  let crushDryGain = null;
  let crushWetGain = null;
  let crushShaper = null;
  let crushFilter = null;
  let crushMixNode = null;

  let flangeDryGain = null;
  let flangeWetGain = null;
  let flangeDelay = null;
  let flangeFeedback = null;
  let flangeLfo = null;
  let flangeLfoGain = null;
  let flangeMixNode = null;

  let chopGain = null;
  let chopLfo = null;
  let chopLfoGain = null;

  let delayDryGain = null;
  let delayNode = null;
  let delayFeedbackGain = null;
  let delayWetGain = null;
  let delayMixNode = null;

  let reverbDryGain = null;
  let reverbWetGain = null;
  let reverbConvolver = null;

  // Registratore Master WAV nativo
  let recProcessor = null;
  let recSilentGain = null;
  let isRecordingMaster = false;
  let recLeftChunks = [];
  let recRightChunks = [];
  let recLength = 0;

  const decodedCache = new Map();
  const activeVoices = {};
  const allLiveVoices = new Set();

  let stopAllEpoch = 0;
  const playRequestId = {};

  function getBufferCacheKey(wavDataUrl, reversed) {
    const len = wavDataUrl.length;
    const head = wavDataUrl.slice(0, 64);
    const tail = wavDataUrl.slice(-64);
    return `${len}_${head}_${tail}_${reversed ? "rev" : "fwd"}`;
  }

  function makeDistortionCurve(amount = 60) {
    const k = typeof amount === "number" ? amount : 60;
    const nSamples = 44100;
    const curve = new Float32Array(nSamples);
    const deg = Math.PI / 180;
    for (let i = 0; i < nSamples; i++) {
      const x = (i * 2) / nSamples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  function makeBitcrushCurve(steps = 12) {
    const nSamples = 44100;
    const curve = new Float32Array(nSamples);
    for (let i = 0; i < nSamples; i++) {
      const x = (i * 2) / nSamples - 1;
      curve[i] = Math.round(x * steps) / steps;
    }
    return curve;
  }

  function createReverbImpulse(ctx, duration = 2.2, decay = 2.5) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  function ensureContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx({ latencyHint: "interactive" });
      const now = audioCtx.currentTime;

      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(0.9, now);

      lowpassFilter = audioCtx.createBiquadFilter();
      lowpassFilter.type = "lowpass";
      lowpassFilter.frequency.setValueAtTime(20000, now);
      lowpassFilter.Q.setValueAtTime(1.2, now);

      highpassFilter = audioCtx.createBiquadFilter();
      highpassFilter.type = "highpass";
      highpassFilter.frequency.setValueAtTime(20, now);
      highpassFilter.Q.setValueAtTime(1.2, now);

      driveDryGain = audioCtx.createGain();
      driveDryGain.gain.setValueAtTime(1, now);
      driveWetGain = audioCtx.createGain();
      driveWetGain.gain.setValueAtTime(0, now);
      waveShaper = audioCtx.createWaveShaper();
      waveShaper.curve = makeDistortionCurve(60);
      waveShaper.oversample = "2x";
      driveMixNode = audioCtx.createGain();
      driveMixNode.gain.setValueAtTime(1, now);

      crushDryGain = audioCtx.createGain();
      crushDryGain.gain.setValueAtTime(1, now);
      crushWetGain = audioCtx.createGain();
      crushWetGain.gain.setValueAtTime(0, now);
      crushShaper = audioCtx.createWaveShaper();
      crushShaper.curve = makeBitcrushCurve(8);
      crushFilter = audioCtx.createBiquadFilter();
      crushFilter.type = "bandpass";
      crushFilter.frequency.setValueAtTime(1800, now);
      crushFilter.Q.setValueAtTime(0.7, now);
      crushMixNode = audioCtx.createGain();
      crushMixNode.gain.setValueAtTime(1, now);

      flangeDryGain = audioCtx.createGain();
      flangeDryGain.gain.setValueAtTime(1, now);
      flangeWetGain = audioCtx.createGain();
      flangeWetGain.gain.setValueAtTime(0, now);
      flangeDelay = audioCtx.createDelay(0.05);
      flangeDelay.delayTime.setValueAtTime(0.005, now);
      flangeFeedback = audioCtx.createGain();
      flangeFeedback.gain.setValueAtTime(0.55, now);
      flangeLfo = audioCtx.createOscillator();
      flangeLfo.type = "sine";
      flangeLfo.frequency.setValueAtTime(0.45, now);
      flangeLfoGain = audioCtx.createGain();
      flangeLfoGain.gain.setValueAtTime(0.003, now);
      flangeLfo.connect(flangeLfoGain);
      flangeLfoGain.connect(flangeDelay.delayTime);
      flangeLfo.start(now);
      flangeMixNode = audioCtx.createGain();
      flangeMixNode.gain.setValueAtTime(1, now);

      chopGain = audioCtx.createGain();
      chopGain.gain.setValueAtTime(1, now);
      chopLfo = audioCtx.createOscillator();
      chopLfo.type = "square";
      chopLfo.frequency.setValueAtTime(8, now);
      chopLfoGain = audioCtx.createGain();
      chopLfoGain.gain.setValueAtTime(0, now);
      chopLfo.connect(chopLfoGain);
      chopLfoGain.connect(chopGain.gain);
      chopLfo.start(now);

      delayDryGain = audioCtx.createGain();
      delayDryGain.gain.setValueAtTime(1, now);
      delayNode = audioCtx.createDelay(1.0);
      delayNode.delayTime.setValueAtTime(0.28, now);
      delayFeedbackGain = audioCtx.createGain();
      delayFeedbackGain.gain.setValueAtTime(0.35, now);
      delayWetGain = audioCtx.createGain();
      delayWetGain.gain.setValueAtTime(0, now);
      delayMixNode = audioCtx.createGain();
      delayMixNode.gain.setValueAtTime(1, now);

      reverbDryGain = audioCtx.createGain();
      reverbDryGain.gain.setValueAtTime(1, now);
      reverbWetGain = audioCtx.createGain();
      reverbWetGain.gain.setValueAtTime(0, now);
      reverbConvolver = audioCtx.createConvolver();
      reverbConvolver.buffer = createReverbImpulse(audioCtx, 2.2, 2.6);

      limiter = audioCtx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-3, now);
      limiter.knee.setValueAtTime(0, now);
      limiter.ratio.setValueAtTime(12, now);
      limiter.attack.setValueAtTime(0.003, now);
      limiter.release.setValueAtTime(0.15, now);

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      analyserData = new Uint8Array(analyser.fftSize);

      masterGain.connect(lowpassFilter);
      lowpassFilter.connect(highpassFilter);

      highpassFilter.connect(driveDryGain);
      driveDryGain.connect(driveMixNode);
      highpassFilter.connect(waveShaper);
      waveShaper.connect(driveWetGain);
      driveWetGain.connect(driveMixNode);

      driveMixNode.connect(crushDryGain);
      crushDryGain.connect(crushMixNode);
      driveMixNode.connect(crushShaper);
      crushShaper.connect(crushFilter);
      crushFilter.connect(crushWetGain);
      crushWetGain.connect(crushMixNode);

      crushMixNode.connect(flangeDryGain);
      flangeDryGain.connect(flangeMixNode);
      crushMixNode.connect(flangeDelay);
      flangeDelay.connect(flangeFeedback);
      flangeFeedback.connect(flangeDelay);
      flangeDelay.connect(flangeWetGain);
      flangeWetGain.connect(flangeMixNode);

      flangeMixNode.connect(chopGain);

      chopGain.connect(delayDryGain);
      delayDryGain.connect(delayMixNode);
      chopGain.connect(delayNode);
      delayNode.connect(delayFeedbackGain);
      delayFeedbackGain.connect(delayNode);
      delayNode.connect(delayWetGain);
      delayWetGain.connect(delayMixNode);

      delayMixNode.connect(reverbDryGain);
      reverbDryGain.connect(limiter);
      delayMixNode.connect(reverbConvolver);
      reverbConvolver.connect(reverbWetGain);
      reverbWetGain.connect(limiter);

      limiter.connect(analyser);
      analyser.connect(audioCtx.destination);
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    return audioCtx;
  }

  function applyToneToFilter(filterNode, tone, now) {
    const t = Math.max(-1, Math.min(1, tone || 0));
    if (Math.abs(t) < 0.03) {
      filterNode.type = "allpass";
      filterNode.frequency.setTargetAtTime(1000, now, 0.015);
      filterNode.Q.setTargetAtTime(0.7, now, 0.015);
    } else if (t < 0) {
      const amount = -t;
      const freq = 18000 * Math.pow(350 / 18000, amount);
      filterNode.type = "lowpass";
      filterNode.frequency.setTargetAtTime(freq, now, 0.015);
      filterNode.Q.setTargetAtTime(1 + amount * 2, now, 0.015);
    } else {
      const amount = t;
      const freq = 40 * Math.pow(3600 / 40, amount);
      filterNode.type = "highpass";
      filterNode.frequency.setTargetAtTime(freq, now, 0.015);
      filterNode.Q.setTargetAtTime(1 + amount * 2, now, 0.015);
    }
  }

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
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    writeString(36, "data");
    view.setUint32(40, interleaved.length * 2, true);

    let offset = 44;
    for (let i = 0; i < interleaved.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, interleaved[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }

    return new Blob([view], { type: "audio/wav" });
  }

  function audioBufferToWavBlob(audioBuffer, startSec = 0, endSec = null) {
    const sr = audioBuffer.sampleRate;
    const sIdx = Math.max(0, Math.min(audioBuffer.length, Math.floor((startSec || 0) * sr)));
    const eIdx = Math.max(
      sIdx + 1,
      Math.min(audioBuffer.length, Math.floor((endSec !== null ? endSec : audioBuffer.duration) * sr))
    );
    const len = eIdx - sIdx;
    const left = audioBuffer.getChannelData(0).subarray(sIdx, eIdx);
    const right =
      audioBuffer.numberOfChannels > 1
        ? audioBuffer.getChannelData(1).subarray(sIdx, eIdx)
        : left;
    return encodeWavBlob([left], [right], len, sr);
  }

  async function extractAudioWavFromVideoFile(file) {
    ensureContext();
    const arrBuf = await file.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrBuf);
    return audioBufferToWavBlob(decoded);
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
    } else if (fxName === "reverb") {
      reverbWetGain.gain.setTargetAtTime(v * 0.9, now, 0.02);
      reverbDryGain.gain.setTargetAtTime(1 - v * 0.35, now, 0.02);
    } else if (fxName === "crush") {
      crushWetGain.gain.setTargetAtTime(v * 0.95, now, 0.02);
      crushDryGain.gain.setTargetAtTime(1 - v * 0.75, now, 0.02);
    } else if (fxName === "chop") {
      chopLfo.frequency.setTargetAtTime(4 + v * 14, now, 0.02);
      chopLfoGain.gain.setTargetAtTime(v * 0.48, now, 0.015);
      chopGain.gain.setTargetAtTime(1 - v * 0.48, now, 0.015);
    } else if (fxName === "flange") {
      flangeWetGain.gain.setTargetAtTime(v * 0.85, now, 0.02);
      flangeLfo.frequency.setTargetAtTime(0.3 + v * 2.2, now, 0.02);
      flangeFeedback.gain.setTargetAtTime(0.3 + v * 0.55, now, 0.02);
    }
  }

  function resetAllFx() {
    if (!audioCtx) return;
    ["lowpass", "highpass", "delay", "drive", "reverb", "crush", "chop", "flange"].forEach((fx) => {
      setPerformFx(fx, 0);
    });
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
    const cacheKey = getBufferCacheKey(wavDataUrl, reversed);
    if (decodedCache.has(cacheKey)) return decodedCache.get(cacheKey);

    const res = await fetch(wavDataUrl);
    const arrBuf = await res.arrayBuffer();
    const baseBuf = await audioCtx.decodeAudioData(arrBuf);
    const finalBuf = reversed ? createReversedBuffer(baseBuf) : baseBuf;
    decodedCache.set(cacheKey, finalBuf);
    return finalBuf;
  }

  function clearCache() {
    decodedCache.clear();
  }

  function isPlaying(key) {
    return Boolean(activeVoices[key]);
  }

  function getPadPlayhead(key) {
    const voice = activeVoices[key];
    if (!voice || !audioCtx) return null;
    const elapsed = Math.max(0, (audioCtx.currentTime - voice.startedAt) * voice.playbackRate);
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

  function setPadPitch(key, semitones) {
    const voice = activeVoices[key];
    if (!voice || !audioCtx) return;
    const rate = Math.pow(2, (semitones || 0) / 12);
    voice.playbackRate = rate;
    voice.source.playbackRate.setTargetAtTime(rate, audioCtx.currentTime, 0.015);
  }

  function setPadPan(key, pan) {
    const voice = activeVoices[key];
    if (!voice || !voice.panner || !audioCtx) return;
    voice.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan || 0)), audioCtx.currentTime, 0.015);
  }

  function setPadTone(key, tone) {
    const voice = activeVoices[key];
    if (!voice || !voice.toneFilter || !audioCtx) return;
    applyToneToFilter(voice.toneFilter, tone, audioCtx.currentTime);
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

  function stopVoiceObject(voice, releaseSec = 0.015) {
    if (!voice) return;
    const rel = Math.max(0.01, releaseSec);
    try {
      const now = audioCtx.currentTime;
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setValueAtTime(voice.gainNode.gain.value, now);
      voice.gainNode.gain.linearRampToValueAtTime(0, now + rel);
      voice.source.stop(now + rel + 0.01);
    } catch {}
    allLiveVoices.delete(voice);
  }

  function stopPad(key, releaseSec = 0.015) {
    playRequestId[key] = (playRequestId[key] || 0) + 1;
    const voice = activeVoices[key];
    if (!voice) return;
    delete activeVoices[key];
    stopVoiceObject(voice, releaseSec);
    if (voice.onEnded) voice.onEnded();
  }

  function releasePad(key, releaseSec = 0.05) {
    stopPad(key, releaseSec);
  }

  function stopAll() {
    stopAllEpoch++;
    Object.keys(activeVoices).forEach((key) => {
      stopPad(key, 0.015);
    });
    Array.from(allLiveVoices).forEach((voice) => {
      stopVoiceObject(voice, 0.015);
    });
    allLiveVoices.clear();
  }

  async function playPad(key, item, onEnded, options = {}) {
    if (!item || !item.wavDataUrl) return false;
    ensureContext();

    const pitchOffset = typeof options.pitchOffset === "number" ? options.pitchOffset : 0;
    const isMelodicKey = Boolean(options.isMelodicKey);

    if (activeVoices[key]) {
      if (item.loop && !isMelodicKey) {
        stopPad(key, 0.02);
        return false;
      } else {
        stopPad(key, 0.01);
      }
    }

    const myEpoch = stopAllEpoch;
    const myReq = (playRequestId[key] || 0) + 1;
    playRequestId[key] = myReq;

    const buffer = await getAudioBuffer(key, item.wavDataUrl, Boolean(item.reverse));

    if (myEpoch !== stopAllEpoch || playRequestId[key] !== myReq) {
      return false;
    }

    const chokeGroup = item.choke && item.choke !== "off" ? String(item.choke) : null;
    if (chokeGroup) {
      Object.keys(activeVoices).forEach((otherKey) => {
        if (otherKey !== key && activeVoices[otherKey]?.choke === chokeGroup) {
          stopPad(otherKey, 0.012);
        }
      });
    }

    const start = Math.max(0, Math.min(item.start ?? 0, buffer.duration));
    const end = Math.max(start + 0.02, Math.min(item.end ?? buffer.duration, buffer.duration));
    const duration = end - start;

    const basePitch = typeof item.pitch === "number" ? item.pitch : 0;
    const playbackRate = Math.pow(2, (basePitch + pitchOffset) / 12);

    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(playbackRate, audioCtx.currentTime);
    const shouldLoop = Boolean(item.loop) && !isMelodicKey;
    source.loop = shouldLoop;
    if (shouldLoop) {
      source.loopStart = start;
      source.loopEnd = end;
    }

    const toneFilter = audioCtx.createBiquadFilter();
    const now = audioCtx.currentTime;
    applyToneToFilter(toneFilter, typeof item.tone === "number" ? item.tone : 0, now);

    let panner = null;
    if (typeof audioCtx.createStereoPanner === "function") {
      panner = audioCtx.createStereoPanner();
      panner.pan.setValueAtTime(typeof item.pan === "number" ? item.pan : 0, now);
    }

    const gainNode = audioCtx.createGain();
    const targetVol = typeof item.volume === "number" ? item.volume : 1;
    const attackSec = Math.max(0.005, typeof item.attack === "number" ? item.attack : 0.005);
    const releaseSec = Math.max(0.01, typeof item.release === "number" ? item.release : 0.03);

    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(targetVol, now + attackSec);

    if (!shouldLoop) {
      const realDuration = duration / playbackRate;
      const fadeOutStart = Math.max(now + attackSec, now + realDuration - Math.min(releaseSec, realDuration * 0.45));
      gainNode.gain.setValueAtTime(targetVol, fadeOutStart);
      gainNode.gain.linearRampToValueAtTime(0, now + realDuration);
    }

    source.connect(toneFilter);
    if (panner) {
      toneFilter.connect(panner);
      panner.connect(gainNode);
    } else {
      toneFilter.connect(gainNode);
    }
    gainNode.connect(masterGain);

    if (shouldLoop) {
      source.start(0, start);
    } else {
      source.start(0, start, duration);
    }

    const voiceObj = {
      source,
      gainNode,
      toneFilter,
      panner,
      startedAt: now,
      start,
      end,
      playbackRate,
      loop: shouldLoop,
      choke: chokeGroup,
      onEnded,
    };

    activeVoices[key] = voiceObj;
    allLiveVoices.add(voiceObj);

    source.onended = () => {
      allLiveVoices.delete(voiceObj);
      if (activeVoices[key]?.source === source) {
        delete activeVoices[key];
        if (onEnded) onEnded();
      }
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
    setPadPitch,
    setPadPan,
    setPadTone,
    setPerformFx,
    resetAllFx,
    playMetronomeClick,
    playPad,
    stopPad,
    releasePad,
    stopAll,
    startMasterRecording,
    stopMasterRecording,
    isMasterRecording,
    audioBufferToWavBlob,
    extractAudioWavFromVideoFile,
  };
})();
