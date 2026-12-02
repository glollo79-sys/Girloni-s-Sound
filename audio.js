(function () {
  let audioCtx = null;
  let masterGain = null;
  let limiter = null;
  let analyser = null;
  let analyserData = null;

  // Nodi FX Master Bus (PERFORM - 8 Effetti)
  let lowpassFilter = null;
  let highpassFilter = null;

  // Drive
  let driveDryGain = null;
  let driveWetGain = null;
  let waveShaper = null;
  let driveMixNode = null;

  // Crush (Lo-Fi Bitcrusher)
  let crushDryGain = null;
  let crushWetGain = null;
  let crushShaper = null;
  let crushFilter = null;
  let crushMixNode = null;

  // Flange (Modulated short delay)
  let flangeDryGain = null;
  let flangeWetGain = null;
  let flangeDelay = null;
  let flangeFeedback = null;
  let flangeLfo = null;
  let flangeLfoGain = null;
  let flangeMixNode = null;

  // Chop (Tremolo / Stutter)
  let chopGain = null;
  let chopLfo = null;
  let chopLfoGain = null;

  // Delay
  let delayDryGain = null;
  let delayNode = null;
  let delayFeedbackGain = null;
  let delayWetGain = null;
  let delayMixNode = null;

  // Reverb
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

  const decodedCache = {};
  const activeVoices = {};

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

      // 1. Lowpass Filter
      lowpassFilter = audioCtx.createBiquadFilter();
      lowpassFilter.type = "lowpass";
      lowpassFilter.frequency.setValueAtTime(20000, now);
      lowpassFilter.Q.setValueAtTime(1.2, now);

      // 2. Highpass Filter
      highpassFilter = audioCtx.createBiquadFilter();
      highpassFilter.type = "highpass";
      highpassFilter.frequency.setValueAtTime(20, now);
      highpassFilter.Q.setValueAtTime(1.2, now);

      // 3. Drive / Distortion
      driveDryGain = audioCtx.createGain();
      driveDryGain.gain.setValueAtTime(1, now);
      driveWetGain = audioCtx.createGain();
      driveWetGain.gain.setValueAtTime(0, now);
      waveShaper = audioCtx.createWaveShaper();
      waveShaper.curve = makeDistortionCurve(60);
      waveShaper.oversample = "2x";
      driveMixNode = audioCtx.createGain();
      driveMixNode.gain.setValueAtTime(1, now);

      // 4. Crush (Lo-Fi Bitcrusher)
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

      // 5. Flange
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

      // 6. Chop (Tremolo / Stutter)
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

      // 7. Delay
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

      // 8. Reverb
      reverbDryGain = audioCtx.createGain();
      reverbDryGain.gain.setValueAtTime(1, now);
      reverbWetGain = audioCtx.createGain();
      reverbWetGain.gain.setValueAtTime(0, now);
      reverbConvolver = audioCtx.createConvolver();
      reverbConvolver.buffer = createReverbImpulse(audioCtx, 2.2, 2.6);

      // Limiter finale anti-distorsione
      limiter = audioCtx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-3, now);
      limiter.knee.setValueAtTime(0, now);
      limiter.ratio.setValueAtTime(12, now);
      limiter.attack.setValueAtTime(0.003, now);
      limiter.release.setValueAtTime(0.15, now);

      // Analyser per VU Meter reale
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      analyserData = new Uint8Array(analyser.fftSize);

      // Catena Master Bus:
      // masterGain -> lowpass -> highpass -> drive -> crush -> flange -> chop -> delay -> reverb -> limiter -> analyser -> destination
      masterGain.connect(lowpassFilter);
      lowpassFilter.connect(highpassFilter);

      // Drive
      highpassFilter.connect(driveDryGain);
      driveDryGain.connect(driveMixNode);
      highpassFilter.connect(waveShaper);
      waveShaper.connect(driveWetGain);
      driveWetGain.connect(driveMixNode);

      // Crush
      driveMixNode.connect(crushDryGain);
      crushDryGain.connect(crushMixNode);
      driveMixNode.connect(crushShaper);
      crushShaper.connect(crushFilter);
      crushFilter.connect(crushWetGain);
      crushWetGain.connect(crushMixNode);

      // Flange
      crushMixNode.connect(flangeDryGain);
      flangeDryGain.connect(flangeMixNode);
      crushMixNode.connect(flangeDelay);
      flangeDelay.connect(flangeFeedback);
      flangeFeedback.connect(flangeDelay);
      flangeDelay.connect(flangeWetGain);
      flangeWetGain.connect(flangeMixNode);

      // Chop
      flangeMixNode.connect(chopGain);

      // Delay
      chopGain.connect(delayDryGain);
      delayDryGain.connect(delayMixNode);
