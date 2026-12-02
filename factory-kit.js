(function () {
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function createNoiseBuffer(ctx, duration) {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  async function renderSound(durationSec, buildGraphFn) {
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const sampleRate = 44100;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const ctx = new OfflineCtx(2, length, sampleRate);
    buildGraphFn(ctx, durationSec);
    const renderedBuffer = await ctx.startRendering();
    const wavBlob = window.GirloniAudio.audioBufferToWavBlob(renderedBuffer);
    const dataUrl = await blobToDataUrl(wavBlob);
    return { dataUrl, duration: renderedBuffer.duration };
  }

  const PRESETS = [
    // 1. KICK 808
    {
      pad: "A1",
      name: "Kick 808",
      choke: "off",
      dur: 0.45,
      build: (ctx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(155, 0);
        osc.frequency.exponentialRampToValueAtTime(42, 0.08);
        osc.frequency.exponentialRampToValueAtTime(34, 0.42);
        gain.gain.setValueAtTime(1, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.44);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.45);
      },
    },
    // 2. SNARE
    {
      pad: "A2",
      name: "Snare",
      choke: "off",
      dur: 0.28,
      build: (ctx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 0.28);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(1200, 0);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.85, 0);
        nGain.gain.exponentialRampToValueAtTime(0.001, 0.24);
        noise.connect(hp);
        hp.connect(nGain);
        nGain.connect(ctx.destination);
        noise.start(0);

        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(210, 0);
        osc.frequency.exponentialRampToValueAtTime(110, 0.09);
        oGain.gain.setValueAtTime(0.7, 0);
        oGain.gain.exponentialRampToValueAtTime(0.001, 0.14);
        osc.connect(oGain);
        oGain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.15);
      },
    },
    // 3. CLAP
    {
      pad: "A3",
      name: "Clap",
      choke: "off",
      dur: 0.3,
      build: (ctx) => {
        [0, 0.014, 0.028].forEach((offset, idx) => {
          const noise = ctx.createBufferSource();
          noise.buffer = createNoiseBuffer(ctx, 0.25);
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(1400, offset);
          bp.Q.setValueAtTime(1.4, offset);
          const gain = ctx.createGain();
          const decay = idx === 2 ? 0.22 : 0.04;
          gain.gain.setValueAtTime(0.75, offset);
          gain.gain.exponentialRampToValueAtTime(0.001, offset + decay);
          noise.connect(bp);
          bp.connect(gain);
          gain.connect(ctx.destination);
          noise.start(offset);
          noise.stop(offset + decay + 0.01);
        });
      },
    },
    // 4. CLOSED HI-HAT (Choke 1)
    {
      pad: "A4",
      name: "Hat Closed",
      choke: "1",
      dur: 0.09,
      build: (ctx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 0.09);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(6500, 0);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.65, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.08);
        noise.connect(hp);
        hp.connect(gain);
        gain.connect(ctx.destination);
        noise.start(0);
      },
    },
    // 5. OPEN HI-HAT (Choke 1)
    {
      pad: "A5",
      name: "Hat Open",
      choke: "1",
      dur: 0.38,
      build: (ctx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 0.38);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(5800, 0);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.6, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.36);
        noise.connect(hp);
        hp.connect(gain);
        gain.connect(ctx.destination);
        noise.start(0);
      },
    },
    // 6. TOM
    {
      pad: "A6",
      name: "Tom Low",
      choke: "off",
      dur: 0.34,
      build: (ctx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(160, 0);
        osc.frequency.exponentialRampToValueAtTime(78, 0.25);
        gain.gain.setValueAtTime(0.9, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.33);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.34);
      },
    },
    // 7. RIMSHOT
    {
      pad: "A7",
      name: "Rimshot",
      choke: "off",
      dur: 0.1,
      build: (ctx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(480, 0);
        osc.frequency.exponentialRampToValueAtTime(220, 0.04);
        gain.gain.setValueAtTime(0.85, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.1);
      },
    },
    // 8. CRASH / PERC
    {
      pad: "A8",
      name: "Crash",
      choke: "off",
      dur: 0.85,
      build: (ctx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 0.85);
        const bp = ctx.createBiquadFilter();
        bp.type = "highpass";
        bp.frequency.setValueAtTime(4200, 0);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.55, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.83);
        noise.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);
        noise.start(0);
      },
    },
    // 9. BASS SUB C
    {
      pad: "A9",
      name: "Bass Sub C",
      choke: "2",
      dur: 0.65,
      build: (ctx) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(65.41, 0); // C2
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(260, 0);
        gain.gain.setValueAtTime(0.001, 0);
        gain.gain.linearRampToValueAtTime(0.95, 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.64);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.65);
      },
    },
    // 10. BASS ACID G
    {
      pad: "A10",
      name: "Bass Acid G",
      choke: "2",
      dur: 0.45,
      build: (ctx) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(98.0, 0); // G2
        lp.type = "lowpass";
        lp.Q.setValueAtTime(6, 0);
        lp.frequency.setValueAtTime(1400, 0);
        lp.frequency.exponentialRampToValueAtTime(180, 0.35);
        gain.gain.setValueAtTime(0.65, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.44);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.45);
      },
    },
    // 11. CHORD Cm
    {
      pad: "A11",
      name: "Chord Cm",
      choke: "2",
      dur: 0.75,
      build: (ctx) => {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(2400, 0);
        lp.frequency.exponentialRampToValueAtTime(550, 0.7);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, 0);
        gain.gain.linearRampToValueAtTime(0.45, 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.74);
        lp.connect(gain);
        gain.connect(ctx.destination);
        [261.63, 311.13, 392.0].forEach((freq) => {
          const osc = ctx.createOscillator();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, 0);
          osc.connect(lp);
          osc.start(0);
          osc.stop(0.75);
        });
      },
    },
    // 12. CHORD Fm
    {
      pad: "A12",
      name: "Chord Fm",
      choke: "2",
      dur: 0.75,
      build: (ctx) => {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(2400, 0);
        lp.frequency.exponentialRampToValueAtTime(550, 0.7);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, 0);
        gain.gain.linearRampToValueAtTime(0.45, 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.74);
        lp.connect(gain);
        gain.connect(ctx.destination);
        [349.23, 415.3, 523.25].forEach((freq) => {
          const osc = ctx.createOscillator();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, 0);
          osc.connect(lp);
          osc.start(0);
          osc.stop(0.75);
        });
      },
    },
    // 13. STAB HOUSE
    {
      pad: "A13",
      name: "House Stab",
      choke: "off",
      dur: 0.3,
      build: (ctx) => {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(3200, 0);
        lp.frequency.exponentialRampToValueAtTime(420, 0.25);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.55, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.29);
        lp.connect(gain);
        gain.connect(ctx.destination);
        [293.66, 349.23, 440.0, 523.25].forEach((freq) => {
          const osc = ctx.createOscillator();
          osc.type = "square";
          osc.frequency.setValueAtTime(freq, 0);
          osc.connect(lp);
          osc.start(0);
          osc.stop(0.3);
        });
      },
    },
    // 14. SYNTH LEAD
    {
      pad: "A14",
      name: "Synth Lead",
      choke: "off",
      dur: 0.45,
      build: (ctx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(523.25, 0); // C5
        gain.gain.setValueAtTime(0.001, 0);
        gain.gain.linearRampToValueAtTime(0.45, 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.44);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.45);
      },
    },
    // 15. FX RISER
    {
      pad: "A15",
      name: "FX Riser",
      choke: "off",
      dur: 1.2,
      build: (ctx) => {
        const noise = ctx.createBufferSource();
        noise.buffer = createNoiseBuffer(ctx, 1.2);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.setValueAtTime(4, 0);
        bp.frequency.setValueAtTime(220, 0);
        bp.frequency.exponentialRampToValueAtTime(5500, 1.15);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.02, 0);
        gain.gain.linearRampToValueAtTime(0.75, 1.05);
        gain.gain.exponentialRampToValueAtTime(0.001, 1.19);
        noise.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);
        noise.start(0);
      },
    },
    // 16. FX LASER
    {
      pad: "A16",
      name: "FX Laser",
      choke: "off",
      dur: 0.32,
      build: (ctx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(1800, 0);
        osc.frequency.exponentialRampToValueAtTime(110, 0.29);
        gain.gain.setValueAtTime(0.55, 0);
        gain.gain.exponentialRampToValueAtTime(0.001, 0.31);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.32);
      },
    },
  ];

  async function generateFactoryBankA() {
    const result = {};
    for (const preset of PRESETS) {
      const { dataUrl, duration } = await renderSound(preset.dur, preset.build);
      result[preset.pad] = {
        wavDataUrl: dataUrl,
        name: preset.name,
        start: 0,
        end: duration,
        volume: 1,
        pitch: 0,
        pan: 0,
        tone: 0,
        attack: 0.005,
        release: 0.03,
        choke: preset.choke,
        oneShot: true,
        loop: false,
        reverse: false,
      };
    }
    return result;
  }

  window.GirloniFactoryKit = {
    generateFactoryBankA,
  };
})();
