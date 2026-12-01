(function () {
  let audioCtx = null;
  let masterGain = null;
  let limiter = null;

  const decodedCache = {};
  const activeVoices = {};

  function ensureContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx({ latencyHint: "interactive" });

      // Master Bus -> Limiter -> Uscita casse
      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(0.9, audioCtx.currentTime);

      limiter = audioCtx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-3, audioCtx.currentTime);
      limiter.knee.setValueAtTime(0, audioCtx.currentTime);
      limiter.ratio.setValueAtTime(12, audioCtx.currentTime);
      limiter.attack.setValueAtTime(0.003, audioCtx.currentTime);
      limiter.release.setValueAtTime(0.15, audioCtx.currentTime);

      masterGain.connect(limiter);
      limiter.connect(audioCtx.destination);
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    return audioCtx;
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

  // Restituisce la posizione corrente (in secondi) della testina per il pad che sta suonando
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
    getAudioBuffer,
    clearCache,
    isPlaying,
    getPadPlayhead,
    setPadVolume,
    playMetronomeClick,
    playPad,
    stopPad,
    stopAll,
  };
})();
