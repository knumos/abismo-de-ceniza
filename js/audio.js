(function () {
  'use strict';
  window.Abismo = window.Abismo || {};

  let audioCtx = null;
  let audioMuted = false;
  let noiseBuffer = null;

  function ensureAudio() {
    if (audioMuted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
  }

  function playTone(freq, type, dur, vol, slideTo) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    }
    gain.gain.setValueAtTime(vol !== undefined ? vol : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  function playNoise(dur, filterFreq, filterType, vol, slideFilterTo) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    if (slideFilterTo) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideFilterTo), now + dur);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur);
  }

  const SFX = {
    slash: () => {
      playTone(210, 'sawtooth', 0.12, 0.1, 85);
      playNoise(0.11, 1400, 'bandpass', 0.09, 420);
    },
    heavySlam: () => {
      playTone(130, 'sawtooth', 0.22, 0.16, 42);
      playNoise(0.2, 600, 'lowpass', 0.16, 120);
    },
    dagger: () => {
      playTone(480, 'triangle', 0.07, 0.09, 190);
      playNoise(0.06, 2800, 'highpass', 0.06, 900);
    },
    jump: () => {
      playTone(320, 'square', 0.09, 0.05, 520);
    },
    dash: () => {
      playNoise(0.18, 1800, 'bandpass', 0.12, 320);
      playTone(280, 'sine', 0.12, 0.06, 140);
    },
    magicBolt: () => {
      playTone(540, 'sine', 0.14, 0.1, 860);
      playTone(270, 'triangle', 0.14, 0.06, 420);
    },
    flaskThrow: () => {
      playTone(320, 'sine', 0.12, 0.08, 520);
      playNoise(0.08, 1200, 'bandpass', 0.05, 600);
    },
    flaskShatter: () => {
      playNoise(0.18, 3200, 'highpass', 0.13, 1200);
      playTone(220, 'triangle', 0.14, 0.08, 90);
    },
    crit: () => {
      playTone(420, 'square', 0.15, 0.12, 140);
      playTone(640, 'triangle', 0.2, 0.1, 240);
      playNoise(0.14, 1600, 'bandpass', 0.1, 400);
    },
    hit: () => {
      playTone(115, 'triangle', 0.13, 0.16, 52);
      playNoise(0.1, 480, 'lowpass', 0.12, 110);
    },
    fleshHit: () => {
      playTone(95, 'sine', 0.12, 0.16, 42);
      playNoise(0.09, 720, 'bandpass', 0.14, 180);
    },
    armorClang: () => {
      playTone(920, 'triangle', 0.11, 0.08, 520);
      playNoise(0.07, 2600, 'highpass', 0.07, 1400);
    },
    armorBreak: () => {
      playTone(680, 'square', 0.14, 0.1, 180);
      playNoise(0.2, 2200, 'bandpass', 0.15, 450);
    },
    bleedTick: () => {
      playTone(140, 'sine', 0.08, 0.05, 72);
    },
    coin: () => {
      playTone(980, 'sine', 0.08, 0.09, 1320);
      setTimeout(() => playTone(1320, 'sine', 0.11, 0.08, 1760), 50);
    },
    lootDrop: () => {
      [440, 554, 659].forEach((f, i) => {
        setTimeout(() => playTone(f, 'triangle', 0.16, 0.08), i * 55);
      });
    },
    equip: () => {
      playTone(320, 'triangle', 0.1, 0.1, 480);
      playNoise(0.09, 2200, 'highpass', 0.07, 900);
    },
    telegraph: () => {
      playTone(720, 'sine', 0.1, 0.05, 540);
    },
    trapOpen: () => {
      playNoise(0.16, 900, 'lowpass', 0.12, 220);
      playTone(150, 'sawtooth', 0.15, 0.09, 75);
    },
    potion: () => {
      playTone(440, 'sine', 0.14, 0.1, 660);
      setTimeout(() => playTone(660, 'sine', 0.18, 0.1, 880), 90);
    },
    fall: () => {
      playTone(260, 'sawtooth', 0.55, 0.17, 42);
      playNoise(0.45, 700, 'lowpass', 0.1, 140);
    },
    chronicle: () => {
      playTone(330, 'triangle', 0.2, 0.1, 495);
      setTimeout(() => playTone(495, 'sine', 0.3, 0.1, 660), 120);
    },
    boss: () => {
      playTone(88, 'sawtooth', 0.45, 0.17, 46);
      playNoise(0.35, 360, 'lowpass', 0.12, 90);
    },
    victory: () => {
      [330, 440, 554, 659].forEach((f, i) => {
        setTimeout(() => playTone(f, 'triangle', 0.28, 0.12), i * 110);
      });
    },
    eventAlert: () => {
      playTone(110, 'sawtooth', 0.42, 0.14, 165);
      setTimeout(() => playTone(220, 'triangle', 0.36, 0.1, 330), 110);
    },
    puzzleStep: () => {
      playTone(523, 'sine', 0.16, 0.11, 784);
    },
    puzzleFail: () => {
      playTone(155, 'sawtooth', 0.22, 0.11, 92);
    },
    gateOpen: () => {
      playNoise(0.34, 380, 'lowpass', 0.15, 110);
      setTimeout(() => playTone(392, 'triangle', 0.26, 0.1, 587), 80);
    }
  };

  window.Abismo.Audio = {
    ensureAudio,
    SFX,
    isMuted: () => audioMuted,
    setMuted: (val) => { audioMuted = !!val; }
  };
})();
