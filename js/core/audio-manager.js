/**
 * Procedural sound design on WebAudio. No recordings ship with the project (see docs/ASSETS.md
 * for the drop-in hook); every cue, and the background music, is synthesised so the game is self-contained.
 * Guards: per-sound minimum interval, and loud cues are staggered so two never fire at once.
 */
const LOUD_GAP_SECONDS = 0.085;
/** A cue asked for while a tap is waking the sound plays once it is awake, if that is within this long (ms). */
const LATE_CUE_MS = 400;
const STORAGE_KEY = 'bridge-builder.muted';

function createNoiseBuffer(context, seconds) {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function shapeGain(gainNode, t0, { attack, peak, hold, release }) {
  const gain = gainNode.gain;
  gain.cancelScheduledValues(t0);
  gain.setValueAtTime(0.0001, t0);
  gain.linearRampToValueAtTime(peak, t0 + attack);
  gain.setValueAtTime(peak, t0 + attack + hold);
  gain.exponentialRampToValueAtTime(0.0001, t0 + attack + hold + release);
}

function makeTone(context, out) {
  return ({ type = 'sine', freq = 440, freqEnd, t0, duration = 0.2, gain = 0.2, attack = 0.005, release, vibrato }) => {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, t0);
    if (freqEnd) oscillator.frequency.exponentialRampToValueAtTime(freqEnd, t0 + duration);
    // vibrato { rate (Hz), depth (a fraction of the pitch) }: the wobble of a cartoon whistle or spring
    if (vibrato) {
      const lfo = context.createOscillator();
      lfo.frequency.value = vibrato.rate;
      const amount = context.createGain();
      amount.gain.setValueAtTime(freq * vibrato.depth, t0);
      if (freqEnd) amount.gain.exponentialRampToValueAtTime(freqEnd * vibrato.depth, t0 + duration);
      lfo.connect(amount).connect(oscillator.frequency);
      lfo.start(t0);
      lfo.stop(t0 + duration + 0.1);
    }
    const gainNode = context.createGain();
    const releaseTime = release ?? duration * 0.6;
    shapeGain(gainNode, t0, { attack, peak: gain, hold: Math.max(0, duration - attack - releaseTime), release: releaseTime });
    oscillator.connect(gainNode).connect(out);
    oscillator.start(t0);
    oscillator.stop(t0 + duration + 0.1);
  };
}

function makeNoise(context, out, buffer) {
  return ({ t0, duration = 0.1, gain = 0.2, filter = 'lowpass', freq = 1200, freqEnd, q = 0.7, attack = 0.004, release }) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const biquad = context.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, t0);
    if (freqEnd) biquad.frequency.exponentialRampToValueAtTime(freqEnd, t0 + duration);
    biquad.Q.value = q;
    const gainNode = context.createGain();
    const releaseTime = release ?? duration * 0.6;
    shapeGain(gainNode, t0, { attack, peak: gain, hold: Math.max(0, duration - attack - releaseTime), release: releaseTime });
    source.connect(biquad).connect(gainNode).connect(out);
    source.start(t0);
    source.stop(t0 + duration + 0.1);
  };
}

/* ---- One-shot cues ---- */
const SOUNDS = {
  /** Spot confetti: a party-popper pop (a puff of noise and a quick upward chirp). */
  pop: {
    minInterval: 0.08,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.07, gain: 0.16, filter: 'bandpass', freq: 1800, freqEnd: 900, q: 0.8, release: 0.06 });
      tone({ t0: t0 + 0.01, type: 'sine', freq: 620, freqEnd: 1500, duration: 0.11, gain: 0.08, release: 0.08 });
    },
  },
  /** Twinkles as confetti falls (three quick high notes). */
  sparkle: {
    minInterval: 0.2,
    play: ({ tone, t0 }) => {
      [2093, 2637, 3136, 4186].forEach((freq, i) => tone({ t0: t0 + i * 0.06, type: 'sine', freq, duration: 0.16, gain: 0.035, release: 0.14 }));
    },
  },

  /** Play is pressed: a soft click, three quick notes climbing to a held top note, twinkles on top ("let's go!"). */
  playStart: {
    loud: true,
    minInterval: 1,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.05, gain: 0.1, filter: 'bandpass', freq: 2400, freqEnd: 1300, q: 0.9, release: 0.04 });
      [[523, 0], [659, 0.07], [784, 0.14], [1046, 0.21]].forEach(([freq, at], i) => {
        const last = i === 3;
        tone({ t0: t0 + at, type: 'triangle', freq, duration: last ? 0.42 : 0.1, gain: 0.075, release: last ? 0.36 : 0.07 });
        tone({ t0: t0 + at, type: 'sine', freq: freq * 2, duration: last ? 0.36 : 0.08, gain: 0.03, release: last ? 0.3 : 0.06 });
      });
      [2093, 2637, 3136].forEach((freq, i) => tone({ t0: t0 + 0.3 + i * 0.05, type: 'sine', freq, duration: 0.18, gain: 0.03, release: 0.15 }));
    },
  },
  uiTap: { minInterval: 0.04, play: ({ tone, t0 }) => tone({ t0, freq: 720, freqEnd: 960, duration: 0.06, gain: 0.08 }) },
  /* ---- Comic touches during play: short and quiet, so they never cover the narration ---- */
  /** The hook arrives over a frame: a soft rising bloop. */
  bloop: { minInterval: 0.25, play: ({ tone, t0 }) => tone({ t0, type: 'sine', freq: 420, freqEnd: 760, duration: 0.12, gain: 0.07, release: 0.08 }) },
  /** A frame is lifted: a springy boing. */
  boing: {
    minInterval: 0.3,
    play: ({ tone, t0 }) => {
      tone({ t0, type: 'sine', freq: 240, freqEnd: 520, duration: 0.09, gain: 0.08 });
      tone({ t0: t0 + 0.09, type: 'sine', freq: 520, freqEnd: 300, duration: 0.22, gain: 0.06, release: 0.18 });
    },
  },
  /** A part of the bridge is finished: a tiny ta-da. */
  tada: {
    minInterval: 1,
    play: ({ tone, t0 }) => {
      tone({ t0, type: 'triangle', freq: 784, duration: 0.1, gain: 0.06 });
      tone({ t0: t0 + 0.11, type: 'triangle', freq: 1047, duration: 0.32, gain: 0.07, release: 0.25 });
      tone({ t0: t0 + 0.11, type: 'sine', freq: 1568, duration: 0.3, gain: 0.025, release: 0.25 });
    },
  },
  /* ---- The opening ceremony and the town on the new bridge ---- */
  /** A friendly two-tone car horn. */
  horn: {
    minInterval: 0.6,
    play: ({ tone, t0 }) => {
      for (const [at, f] of [[0, 392], [0.17, 392]]) {
        tone({ t0: t0 + at, type: 'square', freq: f, duration: 0.13, gain: 0.035, release: 0.04 });
        tone({ t0: t0 + at, type: 'square', freq: f * 1.26, duration: 0.13, gain: 0.03, release: 0.04 });
      }
    },
  },
  /** Bicycle bell: two bright rings. */
  bell: {
    minInterval: 0.6,
    play: ({ tone, t0 }) => {
      for (const at of [0, 0.16]) {
        tone({ t0: t0 + at, type: 'sine', freq: 2100, duration: 0.5, gain: 0.05, release: 0.45 });
        tone({ t0: t0 + at, type: 'sine', freq: 3150, duration: 0.35, gain: 0.025, release: 0.3 });
      }
    },
  },
  /** A little scooter putting past. */
  scooter: {
    minInterval: 0.8,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sawtooth', freq: 88, freqEnd: 120, duration: 0.7, gain: 0.03, release: 0.3 });
      noise({ t0, duration: 0.7, gain: 0.03, filter: 'bandpass', freq: 420, freqEnd: 600, q: 2, release: 0.3 });
    },
  },
  /** The town cheers: a bright swell of voices (filtered noise) under a rising fanfare. */
  cheer: {
    loud: true,
    minInterval: 1,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 1.6, gain: 0.12, filter: 'bandpass', freq: 900, freqEnd: 1500, q: 0.7, attack: 0.25, release: 0.9 });
      noise({ t0: t0 + 0.1, duration: 1.3, gain: 0.07, filter: 'bandpass', freq: 2400, freqEnd: 2000, q: 1.2, attack: 0.2, release: 0.8 });
      [523, 659, 784, 1047].forEach((f, i) => tone({ t0: t0 + 0.05 + i * 0.11, type: 'triangle', freq: f, duration: 0.32, gain: 0.07, release: 0.2 }));
    },
  },
  /** An arrow key: a short plastic click, pitched per direction so the four keys sound distinct. */
  keyTap: {
    minInterval: 0.05,
    play: ({ tone, noise, t0, options }) => {
      const pitch = [1.12, 1, 0.9, 1.04][options?.variant ?? 1];
      noise({ t0, duration: 0.03, gain: 0.12, filter: 'bandpass', freq: 2600 * pitch, q: 1.2 });
      tone({ t0, type: 'triangle', freq: 260 * pitch, freqEnd: 190 * pitch, duration: 0.05, gain: 0.07 });
    },
  },
  /** PICK: a firmer tactile chunk, then a little mechanical tick. */
  pickPress: {
    minInterval: 0.15,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.045, gain: 0.2, freq: 1100 });
      tone({ t0, type: 'sine', freq: 190, freqEnd: 120, duration: 0.09, gain: 0.16 });
      tone({ t0: t0 + 0.07, type: 'square', freq: 1500, duration: 0.025, gain: 0.03 });
    },
  },
  /** DROP: a heavier lever: thunk plus a rising motor start. */
  dropPress: {
    minInterval: 0.2,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.06, gain: 0.2, freq: 800 });
      tone({ t0, type: 'sine', freq: 150, freqEnd: 95, duration: 0.12, gain: 0.18 });
      tone({ t0: t0 + 0.06, type: 'sawtooth', freq: 70, freqEnd: 110, duration: 0.22, gain: 0.03 });
    },
  },
  /** The winch taking the cable in (rising) or paying it out (falling), with a ratchet tick. */
  winchUp: {
    minInterval: 0.25,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sawtooth', freq: 95, freqEnd: 150, duration: 0.42, gain: 0.035, release: 0.2 });
      for (let i = 0; i < 4; i += 1) noise({ t0: t0 + i * 0.09, duration: 0.02, gain: 0.05, filter: 'highpass', freq: 3800 });
    },
  },
  winchDown: {
    minInterval: 0.25,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sawtooth', freq: 150, freqEnd: 92, duration: 0.42, gain: 0.032, release: 0.2 });
      for (let i = 0; i < 4; i += 1) noise({ t0: t0 + i * 0.1, duration: 0.02, gain: 0.045, filter: 'highpass', freq: 3400 });
    },
  },
  clawOpen: {
    minInterval: 0.12,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sawtooth', freq: 230, freqEnd: 410, duration: 0.16, gain: 0.05 });
      noise({ t0, duration: 0.12, gain: 0.05, filter: 'highpass', freq: 2600 });
    },
  },
  clawClose: {
    minInterval: 0.12,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sawtooth', freq: 410, freqEnd: 210, duration: 0.16, gain: 0.05 });
      noise({ t0: t0 + 0.14, duration: 0.035, gain: 0.16, filter: 'bandpass', freq: 1900, q: 2 });
    },
  },
  pickup: {
    loud: true,
    minInterval: 0.2,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sine', freq: 120, freqEnd: 78, duration: 0.2, gain: 0.3 });
      noise({ t0, duration: 0.08, gain: 0.16, freq: 650 });
    },
  },
  placement: {
    loud: true,
    minInterval: 0.2,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.05, gain: 0.2, filter: 'bandpass', freq: 2400, q: 1.5 });
      tone({ t0, type: 'square', freq: 320, freqEnd: 240, duration: 0.12, gain: 0.08 });
      tone({ t0: t0 + 0.03, type: 'sine', freq: 1250, duration: 0.45, gain: 0.06, release: 0.4 });
    },
  },
  bolt: {
    minInterval: 0.06,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'square', freq: 1700, duration: 0.03, gain: 0.05 });
      noise({ t0, duration: 0.03, gain: 0.1, filter: 'highpass', freq: 4200 });
    },
  },
  /** A welding arc: a steady frying hiss with crackles over it (`duration` s); `sputter`: it spits and cuts out. */
  weld: {
    minInterval: 0.2,
    play: ({ tone, noise, t0, options }) => {
      const duration = options?.duration ?? 1;
      const sputter = Boolean(options?.sputter);
      if (!sputter) noise({ t0, duration, gain: 0.045, filter: 'highpass', freq: 3600, attack: 0.03, release: 0.12 });
      tone({ t0, type: 'sawtooth', freq: 100, duration: Math.min(duration, 0.5), gain: 0.012, release: 0.2 });   // the mains hum of the set
      for (let t = 0; t < duration; t += (sputter ? 0.12 : 0.04) + Math.random() * 0.05) {
        noise({ t0: t0 + t, duration: 0.015 + Math.random() * 0.025, gain: 0.05 + Math.random() * 0.09, filter: 'bandpass', freq: 2400 + Math.random() * 3600, q: 1.1, release: 0.01 });
      }
    },
  },
  hammer: {
    minInterval: 0.09,
    play: ({ tone, noise, t0, options }) => {
      const pitch = 200 + (options?.variant ?? 0) * 40;
      noise({ t0, duration: 0.05, gain: 0.22, freq: 1500 });
      tone({ t0, type: 'triangle', freq: pitch, freqEnd: pitch * 0.7, duration: 0.05, gain: 0.1 });
    },
  },
  /** A cartoon hammer hit on steel: knock, ring and a little thud (each corner of a fitted frame). */
  clank: {
    minInterval: 0.08,
    play: ({ tone, noise, t0, options }) => {
      const pitch = [880, 990, 1110][(options?.variant ?? 0) % 3];
      noise({ t0, duration: 0.04, gain: 0.32, filter: 'bandpass', freq: 2600, q: 1.4 });
      tone({ t0, type: 'square', freq: pitch, freqEnd: pitch * 0.94, duration: 0.18, gain: 0.07, release: 0.16 });
      tone({ t0, type: 'sine', freq: pitch * 2.7, duration: 0.22, gain: 0.04, release: 0.2 });
      tone({ t0, type: 'sine', freq: 140, freqEnd: 80, duration: 0.09, gain: 0.22 });
    },
  },
  /* ---- The title sign set down on the deck (js/screens/title-sign.js) ---- */
  /** A cartoon slide whistle falling (options.seconds long). */
  signFall: {
    minInterval: 0.3,
    play: ({ tone, t0, options }) => {
      const seconds = options?.seconds ?? 0.48;
      tone({ t0, type: 'sine', freq: 1750, freqEnd: 400, duration: seconds, gain: 0.075, attack: 0.03, release: 0.07 });
      tone({ t0, type: 'triangle', freq: 3500, freqEnd: 800, duration: seconds, gain: 0.012, attack: 0.03, release: 0.07 });   // the breathy edge
    },
  },
  /** A heavy iron girder dropped, cartoon style (options.size 0..1; user, 16 Dec: "like an iron drop, comical"): a deep
   *  thud and a knock, the crack of the hit, then a big CLANG whose ring wobbles (wang-ang-ang) as it dies away. */
  signClang: {
    loud: true,
    minInterval: 0.08,
    play: ({ tone, noise, t0, options }) => {
      const size = options?.size ?? 1;
      tone({ t0, type: 'sine', freq: 95, freqEnd: 36, duration: 0.45, gain: 0.36 * size, release: 0.38 });     // the weight
      tone({ t0, type: 'triangle', freq: 230, freqEnd: 95, duration: 0.11, gain: 0.14 * size });                // knock
      noise({ t0, duration: 0.08, gain: 0.26 * size, filter: 'lowpass', freq: 2600 });                        // the crack
      // A free iron beam's modes (1 : 2.76 : 5.40 : 8.93 : 13.34) ring on; a slow wobble makes the ring "wang". A
      // smaller hit rings higher and shorter.
      const base = 150 * (1.3 - 0.3 * size);
      [[1, 1.7, 0.075], [2.76, 1.3, 0.06], [5.4, 0.95, 0.045], [8.93, 0.65, 0.03], [13.34, 0.4, 0.018]].forEach(([ratio, seconds, gain]) => {
        tone({ t0, type: 'sine', freq: base * ratio, duration: seconds * (0.45 + 0.55 * size), gain: gain * size,
          release: seconds * 0.9, vibrato: { rate: 6.5, depth: 0.014 } });
      });
      noise({ t0: t0 + 0.02, duration: 0.14 + 0.22 * size, gain: 0.05 * size, filter: 'bandpass', freq: 3200, q: 0.8, release: 0.18 });  // grit
    },
  },
  /* ---- The title sign's cartoon drop (title-sign.js) ---- */
  /** A cartoon slide whistle, falling (options.seconds), with a wobble in it. */
  comicWhistle: {
    minInterval: 0.3,
    play: ({ tone, t0, options }) => {
      const seconds = (options?.seconds ?? 0.48) + 0.05;
      tone({ t0, type: 'sine', freq: 2200, freqEnd: 360, duration: seconds, gain: 0.11, attack: 0.02, release: 0.06, vibrato: { rate: 12, depth: 0.03 } });
      tone({ t0, type: 'triangle', freq: 4400, freqEnd: 720, duration: seconds, gain: 0.014, attack: 0.02, release: 0.06, vibrato: { rate: 12, depth: 0.03 } });
    },
  },
  /** A cartoon spring: boi-oi-oing (the sign bouncing up off the deck). */
  comicBoing: {
    minInterval: 0.25,
    play: ({ tone, t0, options }) => {
      const size = options?.size ?? 1;
      tone({ t0, type: 'triangle', freq: 140, freqEnd: 400, duration: 0.55, gain: 0.12 * size, attack: 0.006, release: 0.4, vibrato: { rate: 15, depth: 0.14 } });
      tone({ t0, type: 'sine', freq: 280, freqEnd: 800, duration: 0.45, gain: 0.045 * size, attack: 0.006, release: 0.32, vibrato: { rate: 15, depth: 0.14 } });
    },
  },
  /** A wobbly wah-wah as the sign rocks still. */
  comicWobble: {
    minInterval: 0.3,
    play: ({ tone, t0 }) => {
      tone({ t0, type: 'triangle', freq: 330, freqEnd: 196, duration: 0.7, gain: 0.07, attack: 0.02, release: 0.45, vibrato: { rate: 7, depth: 0.09 } });
      tone({ t0, type: 'sine', freq: 165, freqEnd: 98, duration: 0.7, gain: 0.04, attack: 0.02, release: 0.45, vibrato: { rate: 7, depth: 0.09 } });
    },
  },
  /** Loose bolts rattling as the sign rocks still. */
  signRattle: {
    minInterval: 0.3,
    play: ({ tone, noise, t0 }) => {
      [0, 0.1, 0.21, 0.3, 0.38].forEach((dt, i) => {
        noise({ t0: t0 + dt, duration: 0.025, gain: 0.06 - i * 0.009, filter: 'bandpass', freq: 3800 + (i % 2) * 900, q: 2 });
        tone({ t0: t0 + dt, type: 'square', freq: 2100 + (i % 2) * 380, duration: 0.03, gain: 0.014 - i * 0.002 });
      });
    },
  },
  ding: {
    minInterval: 0.3,
    play: ({ tone, t0 }) => {
      tone({ t0, type: 'sine', freq: 1760, duration: 0.55, gain: 0.12, release: 0.5 });
      tone({ t0, type: 'sine', freq: 2637, duration: 0.3, gain: 0.04, release: 0.28 });
    },
  },
  correct: {
    loud: true,
    minInterval: 0.5,
    play: ({ tone, t0 }) => {
      [523, 659, 784, 1046].forEach((freq, index) => tone({ t0: t0 + index * 0.09, type: 'sine', freq, duration: 0.34, gain: 0.14, release: 0.28 }));
    },
  },
  incorrect: {
    loud: true,
    minInterval: 0.5,
    play: ({ tone, t0 }) => {
      tone({ t0, type: 'triangle', freq: 330, freqEnd: 300, duration: 0.26, gain: 0.16 });
      tone({ t0: t0 + 0.26, type: 'triangle', freq: 262, freqEnd: 236, duration: 0.36, gain: 0.16 });
    },
  },
  // A cartoon splash (a frame dropped in the water): a deep "bloop" as it goes in, the water thrown up, droplets
  // falling back (user, 16 Dec: the drop was not heard).
  splash: {
    loud: true,
    minInterval: 0.5,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sine', freq: 620, freqEnd: 130, duration: 0.2, gain: 0.32 });
      noise({ t0, duration: 0.6, gain: 0.5, filter: 'bandpass', freq: 1300, freqEnd: 350, q: 1.1, release: 0.45 });
      noise({ t0: t0 + 0.04, duration: 0.35, gain: 0.18, filter: 'highpass', freq: 3000 });
      [[0.2, 1500], [0.29, 1150], [0.37, 1750], [0.46, 1300]].forEach(([at, freq]) =>
        tone({ t0: t0 + at, type: 'sine', freq, freqEnd: freq * 0.6, duration: 0.06, gain: 0.09 }));
    },
  },
  celebration: {
    loud: true,
    minInterval: 1,
    play: ({ tone, t0 }) => {
      const notes = [[523, 0], [659, 0.14], [784, 0.28], [1046, 0.42]];
      notes.forEach(([freq, offset]) => tone({ t0: t0 + offset, type: 'triangle', freq, duration: 0.3, gain: 0.14, release: 0.22 }));
      [523, 659, 784, 1046].forEach((freq) => tone({ t0: t0 + 0.62, type: 'sine', freq, duration: 1.1, gain: 0.06, release: 0.9 }));
    },
  },
  whoosh: {
    minInterval: 0.2,
    play: ({ noise, t0 }) => noise({ t0, duration: 0.38, gain: 0.2, filter: 'bandpass', freq: 500, freqEnd: 2600, q: 0.9, release: 0.2 }),
  },
  /** The pontoon surfaces: a run of rising bubbles, then the water breaks. */
  surface: {
    loud: true,
    minInterval: 0.8,
    play: ({ tone, noise, t0 }) => {
      [0, 0.07, 0.14, 0.2, 0.27].forEach((dt, i) => tone({ t0: t0 + dt, type: 'sine', freq: 300 + i * 70, freqEnd: 620 + i * 90, duration: 0.08, gain: 0.05, release: 0.06 }));
      noise({ t0: t0 + 0.28, duration: 0.6, gain: 0.26, filter: 'bandpass', freq: 600, freqEnd: 1600, q: 1, release: 0.4 });
      noise({ t0: t0 + 0.33, duration: 0.35, gain: 0.1, filter: 'highpass', freq: 3000 });
    },
  },
  /** A frame lands on the pontoon: a cartoon plonk (a low knock and a springy twang). */
  plonk: {
    minInterval: 0.06,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sine', freq: 150, freqEnd: 70, duration: 0.16, gain: 0.22 });
      noise({ t0, duration: 0.05, gain: 0.1, freq: 900 });
      tone({ t0: t0 + 0.03, type: 'triangle', freq: 660, freqEnd: 880, duration: 0.07, gain: 0.05 });
      tone({ t0: t0 + 0.1, type: 'triangle', freq: 880, freqEnd: 520, duration: 0.16, gain: 0.04, release: 0.12 });
    },
  },
  thud: {
    loud: true,
    minInterval: 0.2,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sine', freq: 90, freqEnd: 55, duration: 0.22, gain: 0.28 });
      noise({ t0, duration: 0.06, gain: 0.14, freq: 500 });
    },
  },

  /* ---- The lesson's cues (the Triangle Workshop) ---- */
  /** A small bright chime for praise. */
  chime: {
    loud: true,
    minInterval: 0.4,
    play: ({ tone, t0 }) => {
      tone({ t0, type: 'sine', freq: 1318, duration: 0.7, gain: 0.08, release: 0.6 });
      tone({ t0: t0 + 0.09, type: 'sine', freq: 1975, duration: 0.8, gain: 0.06, release: 0.7 });
    },
  },
  /** A checkpoint is passed: a short brassy fanfare, bigger than one right answer. */
  fanfare: {
    loud: true,
    minInterval: 1.5,
    play: ({ tone, t0 }) => {
      [[392, 0, 0.12], [523, 0.12, 0.12], [659, 0.24, 0.12], [784, 0.36, 0.5]].forEach(([freq, at, d]) => {
        tone({ t0: t0 + at, type: 'square', freq, duration: d, gain: 0.05, release: d * 0.6 });
        tone({ t0: t0 + at, type: 'triangle', freq: freq * 2, duration: d, gain: 0.05, release: d * 0.6 });
      });
      [523, 659, 784, 1046].forEach((freq) => tone({ t0: t0 + 0.36, type: 'sine', freq, duration: 1.0, gain: 0.05, release: 0.8 }));
    },
  },
  /** A measurement lands on its tag: a tape click and a small bright tone. */
  measure: {
    minInterval: 0.15,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.03, gain: 0.14, filter: 'bandpass', freq: 3200, q: 2 });
      tone({ t0: t0 + 0.02, type: 'sine', freq: 880, freqEnd: 1180, duration: 0.14, gain: 0.07, release: 0.1 });
    },
  },
  /** The blueprint unrolled onto the table: a paper flutter and a soft landing. */
  paperUnfold: {
    minInterval: 1,
    play: ({ noise, tone, t0 }) => {
      for (let i = 0; i < 9; i += 1) noise({ t0: t0 + i * 0.1, duration: 0.12, gain: 0.05 + Math.random() * 0.04, filter: 'bandpass', freq: 1300 + Math.random() * 1600, q: 0.8, release: 0.08 });
      noise({ t0: t0 + 1, duration: 0.16, gain: 0.1, filter: 'lowpass', freq: 600, release: 0.12 });
      tone({ t0: t0 + 1, type: 'sine', freq: 110, freqEnd: 70, duration: 0.12, gain: 0.08 });
    },
  },
  /* ---- The blueprint and its tools (the lesson) ---- */
  /** A pencil line on paper: a grainy scratch for as long as the line takes (options.seconds). */
  pencil: {
    minInterval: 0.05,
    play: ({ noise, t0, options }) => {
      const seconds = Math.max(0.12, Math.min(1.4, options?.seconds ?? 0.4));
      const grains = Math.max(2, Math.round(seconds / 0.07));
      for (let i = 0; i < grains; i += 1) {
        noise({ t0: t0 + (i * seconds) / grains, duration: 0.09, gain: 0.03 + Math.random() * 0.025, filter: 'bandpass', freq: 2800 + Math.random() * 900, q: 1.1, attack: 0.01, release: 0.06 });
      }
    },
  },
  /** The protractor slid onto the paper. */
  protractorSlide: {
    minInterval: 0.3,
    play: ({ noise, t0 }) => noise({ t0, duration: 0.5, gain: 0.05, filter: 'lowpass', freq: 1100, freqEnd: 700, attack: 0.05, release: 0.25 }),
  },
  /** The reading sweeping along the scale: soft ticks under a rising tone. */
  protractorSweep: {
    minInterval: 0.3,
    play: ({ tone, noise, t0, options }) => {
      const seconds = Math.max(0.3, Math.min(1.6, options?.seconds ?? 1));
      tone({ t0, type: 'sine', freq: 520, freqEnd: 880, duration: seconds, gain: 0.025, attack: 0.05, release: 0.2 });
      for (let i = 0; i < Math.round(seconds / 0.09); i += 1) noise({ t0: t0 + i * 0.09, duration: 0.012, gain: 0.03, filter: 'highpass', freq: 4500 });
    },
  },
  /** Two sides become equal: a double click that settles. */
  snapEqual: {
    minInterval: 0.2,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.025, gain: 0.14, filter: 'bandpass', freq: 2400, q: 2 });
      tone({ t0, type: 'triangle', freq: 660, duration: 0.07, gain: 0.07 });
      tone({ t0: t0 + 0.08, type: 'triangle', freq: 880, duration: 0.12, gain: 0.07, release: 0.1 });
    },
  },
  /** A right angle locks in: a firmer click with a ping. */
  snapRight: {
    minInterval: 0.2,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.035, gain: 0.2, filter: 'bandpass', freq: 1900, q: 2 });
      tone({ t0, type: 'square', freq: 440, freqEnd: 330, duration: 0.06, gain: 0.05 });
      tone({ t0: t0 + 0.05, type: 'sine', freq: 1320, duration: 0.3, gain: 0.06, release: 0.26 });
    },
  },
  /** A wrong pick: a soft, neutral two-note nudge (no buzzer). */
  softNo: {
    minInterval: 0.4,
    play: ({ tone, t0 }) => {
      tone({ t0, type: 'sine', freq: 392, freqEnd: 370, duration: 0.14, gain: 0.07 });
      tone({ t0: t0 + 0.16, type: 'sine', freq: 330, freqEnd: 311, duration: 0.2, gain: 0.07, release: 0.15 });
    },
  },
  /** A name tag stamped onto the paper. */
  stamp: {
    minInterval: 0.12,
    play: ({ tone, noise, t0 }) => {
      tone({ t0, type: 'sine', freq: 170, freqEnd: 72, duration: 0.12, gain: 0.2 });
      noise({ t0, duration: 0.06, gain: 0.12, filter: 'lowpass', freq: 1000 });
    },
  },
  /** The blade reels back in and snaps home. */
  tapeIn: {
    minInterval: 0.3,
    play: ({ noise, tone, t0 }) => {
      noise({ t0, duration: 0.34, gain: 0.07, filter: 'bandpass', freq: 1200, freqEnd: 3200, q: 1.4, release: 0.1 });
      noise({ t0: t0 + 0.36, duration: 0.03, gain: 0.22, filter: 'bandpass', freq: 1900, q: 2 });
      tone({ t0: t0 + 0.36, type: 'sine', freq: 180, freqEnd: 90, duration: 0.08, gain: 0.12 });
    },
  },
  /** The tape's lock button: a firm plastic click. */
  tapeLock: {
    minInterval: 0.1,
    play: ({ tone, noise, t0 }) => {
      noise({ t0, duration: 0.025, gain: 0.2, filter: 'bandpass', freq: 2500, q: 2.5 });
      tone({ t0, type: 'square', freq: 1150, freqEnd: 900, duration: 0.03, gain: 0.03 });
    },
  },
  /** The tape's blade running out: a fast ratchet over a low whirr. */
  tapeOut: {
    minInterval: 0.3,
    play: ({ tone, noise, t0, options }) => {
      const seconds = Math.max(0.3, Math.min(1.6, options?.seconds ?? 1));
      tone({ t0, type: 'sawtooth', freq: 150, freqEnd: 230, duration: seconds, gain: 0.018, release: 0.2 });
      const clicks = Math.round(seconds / 0.045);
      for (let i = 0; i < clicks; i += 1) {
        const at = t0 + seconds * Math.pow(i / clicks, 1.4);
        noise({ t0: at, duration: 0.018, gain: 0.05 * (1 - (i / clicks) * 0.5), filter: 'bandpass', freq: 3400, q: 2.2, attack: 0.002, release: 0.012 });
      }
    },
  },
  /** A corner picked up to drag. */
  vertexPick: { minInterval: 0.15, play: ({ tone, t0 }) => tone({ t0, type: 'sine', freq: 520, freqEnd: 700, duration: 0.08, gain: 0.06 }) },
};

/* ---- Loops ---- */
const LOOPS = {
  craneMotor: {
    start({ context, out, options }) {
      const heavy = Boolean(options?.heavy);
      const master = context.createGain();
      master.gain.setValueAtTime(0.0001, context.currentTime);
      master.gain.linearRampToValueAtTime(heavy ? 0.055 : 0.045, context.currentTime + 0.12);
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = heavy ? 320 : 420;
      filter.connect(master).connect(out);
      const oscillators = [heavy ? 52 : 64, heavy ? 79 : 97].map((freq) => {
        const oscillator = context.createOscillator();
        oscillator.type = 'sawtooth';
        oscillator.frequency.value = freq;
        oscillator.connect(filter);
        oscillator.start();
        return oscillator;
      });
      const wobble = context.createOscillator();
      wobble.frequency.value = heavy ? 6 : 9;
      const wobbleGain = context.createGain();
      wobbleGain.gain.value = 0.012;
      wobble.connect(wobbleGain).connect(master.gain);
      wobble.start();
      return {
        stop() {
          const now = context.currentTime;
          master.gain.cancelScheduledValues(now);
          master.gain.setTargetAtTime(0.0001, now, 0.05);
          setTimeout(() => {
            oscillators.forEach((oscillator) => oscillator.stop());
            wobble.stop();
          }, 300);
        },
      };
    },
  },
  /** The hoist winch while the player raises or lowers the claw: a higher whirr than the trolley motor. */
  winch: {
    start({ context, out }) {
      const master = context.createGain();
      master.gain.setValueAtTime(0.0001, context.currentTime);
      master.gain.linearRampToValueAtTime(0.03, context.currentTime + 0.08);
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 700;
      filter.Q.value = 1.4;
      filter.connect(master).connect(out);
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = 118;
      oscillator.connect(filter);
      oscillator.start();
      const flutter = context.createOscillator();
      flutter.frequency.value = 22;
      const flutterGain = context.createGain();
      flutterGain.gain.value = 0.008;
      flutter.connect(flutterGain).connect(master.gain);
      flutter.start();
      return {
        stop() {
          const now = context.currentTime;
          master.gain.cancelScheduledValues(now);
          master.gain.setTargetAtTime(0.0001, now, 0.04);
          setTimeout(() => { oscillator.stop(); flutter.stop(); }, 250);
        },
      };
    },
  },
  construction: {
    start({ context, out, buffer }) {
      const tone = makeTone(context, out);
      const noise = makeNoise(context, out, buffer);
      let beat = 0;
      const timer = setInterval(() => {
        const t0 = context.currentTime + 0.02;
        const variant = beat % 3;
        noise({ t0, duration: 0.05, gain: 0.16, freq: 1400 + variant * 300 });
        tone({ t0, type: 'triangle', freq: 210 + variant * 35, freqEnd: 150, duration: 0.05, gain: 0.07 });
        if (beat % 4 === 2) tone({ t0, type: 'sawtooth', freq: 150, freqEnd: 190, duration: 0.3, gain: 0.025, release: 0.2 });
        beat += 1;
      }, 175);
      return { stop: () => clearInterval(timer) };
    },
  },
};

/* ---- Background music: a light, looping construction-site tune, synthesised (no file ships) ----
   104 BPM, eight bars in C major (C G Am F C G F G): marimba melody, plucked off-beat chords, soft
   bass and kick, a shaker on every eighth. Notes are scheduled slightly ahead on the audio clock, so
   timing stays tight whatever the frame rate. */
const BPM = 104;
const EIGHTH = 60 / BPM / 2;
const CHORDS = [[60, 64, 67], [59, 62, 67], [57, 60, 64], [57, 60, 65], [60, 64, 67], [59, 62, 67], [57, 60, 65], [59, 62, 67]];
const BASS = [36, 43, 45, 41, 36, 43, 41, 43];
/** [beat, midi note, length in beats] over the 32-beat loop. */
const MELODY = [
  [0, 76, 1], [1, 79, 1], [2, 81, 1], [3, 79, 1],
  [4, 74, 2], [6, 79, 1], [7, 76, 1],
  [8, 76, 1], [9, 81, 1], [10, 79, 1], [11, 76, 1],
  [12, 74, 1], [13, 72, 2],
  [16, 79, 1], [17, 81, 1], [18, 84, 1], [19, 81, 1],
  [20, 79, 1], [21, 76, 1], [22, 74, 2],
  [24, 72, 1], [25, 74, 1], [26, 76, 1], [27, 79, 1],
  [28, 74, 2], [30, 79, 0.5], [30.5, 76, 0.5], [31, 74, 1],
];
const MELODY_BY_STEP = new Map(MELODY.map(([beat, note, length]) => [Math.round(beat * 2), [note, length]]));
const midiHz = (note) => 440 * Math.pow(2, (note - 69) / 12);

function createMusic(context, out, noiseBuffer) {
  const bus = context.createGain();
  bus.gain.value = 0;
  bus.connect(out);
  let timer = 0;
  let mode = 'site';                // 'site': the full groove; 'workshop': soft, no drums, a quiet site ambience under it
  let ambience = null;
  let nextTime = 0;
  let step = 0;

  function envelope(t0, peak, decay) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    gain.connect(bus);
    return gain;
  }
  function osc(type, freq, t0, length, destination) {
    const node = context.createOscillator();
    node.type = type;
    node.frequency.setValueAtTime(freq, t0);
    node.connect(destination);
    node.start(t0);
    node.stop(t0 + length + 0.05);
    return node;
  }
  /** Marimba-like mallet: a sine fundamental and a short bright fourth partial. */
  function mallet(note, t0, length, peak) {
    const decay = Math.min(1.1, 0.35 + length * EIGHTH);
    osc('sine', midiHz(note), t0, decay, envelope(t0, peak, decay));
    osc('sine', midiHz(note) * 4, t0, 0.09, envelope(t0, peak * 0.22, 0.09));
  }
  function pluck(note, t0, peak) {
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200;
    filter.connect(envelope(t0, peak, 0.22));
    osc('triangle', midiHz(note), t0, 0.22, filter);
  }
  function bass(note, t0, peak) {
    const decay = EIGHTH * 1.8;
    osc('triangle', midiHz(note), t0, decay, envelope(t0, peak, decay));
    osc('sine', midiHz(note), t0, decay, envelope(t0, peak * 0.8, decay));
    osc('triangle', midiHz(note) * 2, t0, decay, envelope(t0, peak * 0.5, decay));   // an octave up: heard on small speakers
  }
  function kick(t0, peak) {
    const node = osc('sine', 120, t0, 0.16, envelope(t0, peak, 0.16));
    node.frequency.exponentialRampToValueAtTime(48, t0 + 0.14);
  }
  function shaker(t0, peak) {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    source.connect(filter).connect(envelope(t0, peak, 0.05));
    source.start(t0, Math.random() * 1.2);
    source.stop(t0 + 0.07);
  }

  function scheduleStep(index, t0) {
    const inBar = index % 8;
    const bar = Math.floor(index / 8);
    const soft = mode === 'workshop';
    if (inBar === 0 || inBar === 4) {
      if (!soft) kick(t0, 0.12);
      bass(BASS[bar] + (inBar === 4 ? 7 : 0), t0, soft ? 0.06 : 0.1);
    }
    if (index % 2 === 1) CHORDS[bar].forEach((note) => pluck(note, t0, soft ? 0.028 : 0.04));
    if (!soft) shaker(t0, index % 2 ? 0.035 : 0.022);
    const melody = MELODY_BY_STEP.get(index);
    if (melody) mallet(melody[0], t0, melody[1] * 2, soft ? 0.08 : 0.12);
  }
  /** A faint site air under the workshop music: far traffic and wind, low-passed noise. */
  function startAmbience() {
    if (ambience) return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    const gain = context.createGain();
    gain.gain.value = 0.0001;
    gain.gain.setTargetAtTime(0.05, context.currentTime, 1.2);
    source.connect(filter).connect(gain).connect(bus);
    source.start();
    ambience = { source, gain };
  }
  function stopAmbience() {
    if (!ambience) return;
    const { source, gain } = ambience;
    ambience = null;
    gain.gain.setTargetAtTime(0.0001, context.currentTime, 0.4);
    source.stop(context.currentTime + 2);
  }

  function tick() {
    const now = context.currentTime;
    if (nextTime < now - 0.1) nextTime = now + 0.05;      // after a stall, rejoin the beat instead of bursting
    while (nextTime < now + 0.2) {
      scheduleStep(step, nextTime);
      nextTime += EIGHTH;
      step = (step + 1) % 64;
    }
  }

  return {
    start() {
      if (timer) return;
      const now = context.currentTime;
      nextTime = now + 0.08;
      step = 0;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.exponentialRampToValueAtTime(1, now + 1.6);
      tick();
      timer = setInterval(tick, 50);
      if (mode === 'workshop') startAmbience();
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = 0;
      stopAmbience();
      const now = context.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0.0001, now, 0.25);
    },
    /** Music sits further under the narration than the effects do. */
    duck(on) {
      if (!timer) return;
      bus.gain.setTargetAtTime(on ? 0.55 : 1, context.currentTime, 0.12);
    },
    get playing() {
      return Boolean(timer);
    },
    /** The lesson's softer arrangement ('workshop') or the full groove ('site'): a short dip in level carries the
     *  change (a crossfade, never a cut), and the site ambience fades in or out under it. */
    setMode(next) {
      const wanted = next === 'workshop' ? 'workshop' : 'site';
      if (wanted !== mode && timer) {
        const now = context.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(0.35, now, 0.15);
        bus.gain.setTargetAtTime(1, now + 0.6, 0.35);
      }
      mode = wanted;
      if (mode === 'workshop' && timer) startAmbience();
      else stopAmbience();
    },
  };
}

function readStoredMute() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function createAudioManager() {
  let context = null;
  let master = null;
  let noiseBuffer = null;
  let muted = readStoredMute();
  let ducked = false;
  let lastLoudAt = 0;
  let waking = null;                 // the browser waking the sound after a tap (resume() under way)
  const lastPlayed = new Map();
  const activeLoops = new Map();
  const listeners = new Set();
  let music = null;
  let musicWanted = false;
  let musicPaused = false;
  let musicMode = 'site';

  /** The music plays only while it is wanted, the page is in view, audio runs and the sound is on: muted, nothing is
   *  scheduled at all (no notes are made only to be silenced). */
  function syncMusic() {
    if (!context) return;
    if (!music) { music = createMusic(context, master, noiseBuffer); music.setMode(musicMode); }
    const shouldPlay = musicWanted && !musicPaused && !muted && context.state === 'running';
    if (shouldPlay && !music.playing) music.start();
    else if (!shouldPlay && music.playing) music.stop();
  }

  function ensureContext() {
    if (context) return context;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
    noiseBuffer = createNoiseBuffer(context, 1.5);
    return context;
  }

  function isReady() {
    const ctx = ensureContext();
    return Boolean(ctx && ctx.state === 'running');
  }

  function applyMasterGain() {
    if (!master) return;
    const target = muted ? 0 : ducked ? 0.42 : 1;
    master.gain.setTargetAtTime(target, context.currentTime, 0.06);
  }

  return {
    /** Call from a user gesture so the browser allows audio. Resolves true once sound can play (at once where the
     *  browser already allows it; a call outside a gesture resolves only if and when it does). */
    unlock() {
      // iPhone: play through the silent switch like a video does (Safari 17+), not as a muted ringer sound.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }
      const ctx = ensureContext();
      if (!ctx) return Promise.resolve(false);
      if (ctx.state !== 'suspended') return Promise.resolve(isReady());
      const resumed = ctx.resume().then(() => isReady(), () => false);
      waking = resumed;
      resumed.then(() => { if (waking === resumed) waking = null; });
      return resumed;
    },
    /** True once the browser lets sound play (after the first tap, or at once where autoplay is allowed). */
    get ready() {
      return isReady();
    },
    play(name, options) {
      const definition = SOUNDS[name];
      if (!definition) {
        console.warn(`[audio] unknown sound: ${name}`);
        return;
      }
      if (muted) return;                             // muted: nothing is scheduled
      if (!isReady()) {
        // The first tap on a fresh page (Play) wakes the sound and asks for its own cue in the same moment, before
        // the browser has finished waking it: the cue waits for that (a few ms) instead of being dropped (user,
        // 16 Dec: Play was silent). A cue asked for long before a tap (the title's drop) is not played late.
        const asked = performance.now();
        waking?.then((ok) => { if (ok && performance.now() - asked < LATE_CUE_MS) this.play(name, options); });
        return;
      }
      const now = context.currentTime;
      if (now - (lastPlayed.get(name) ?? -Infinity) < (definition.minInterval ?? 0.05)) return;   // (a first play is never held back)
      let t0 = now + 0.005;
      if (definition.loud) {
        if (t0 - lastLoudAt < LOUD_GAP_SECONDS) t0 = lastLoudAt + LOUD_GAP_SECONDS;
        lastLoudAt = t0;
      }
      lastPlayed.set(name, now);
      // options.pitch (a streak climbing) scales every tone of the cue; noise stays as it is.
      const pitch = options?.pitch ?? 1;
      const baseTone = makeTone(context, master);
      const tone = pitch === 1 ? baseTone : (args) => baseTone({ ...args, freq: args.freq * pitch, ...(args.freqEnd ? { freqEnd: args.freqEnd * pitch } : {}) });
      definition.play({ t0, options, tone, noise: makeNoise(context, master, noiseBuffer) });
    },
    startLoop(name, options) {
      if (muted || activeLoops.has(name) || !LOOPS[name] || !isReady()) return;
      activeLoops.set(name, LOOPS[name].start({ context, out: master, buffer: noiseBuffer, options }));
    },
    stopLoop(name) {
      const handle = activeLoops.get(name);
      if (!handle) return;
      activeLoops.delete(name);
      handle.stop();
    },
    stopAllLoops() {
      for (const name of [...activeLoops.keys()]) this.stopLoop(name);
    },
    isLooping(name) {
      return activeLoops.has(name);
    },
    get muted() {
      return muted;
    },
    setMuted(value) {
      muted = Boolean(value);
      applyMasterGain();
      if (muted) this.stopAllLoops();
      syncMusic();
      try {
        localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      } catch {
        /* storage unavailable: mute still applies for this session */
      }
      for (const listener of listeners) listener(muted);
    },
    /** Effects sit under the narration while a voice line plays. */
    duck(on) {
      ducked = Boolean(on);
      applyMasterGain();
      music?.duck(ducked);
    },
    /** Background music: starts once audio is unlocked (the Start tap), loops until stopped. */
    startMusic() {
      musicWanted = true;
      const ctx = ensureContext();
      if (!ctx) return;
      if (ctx.state === 'running') syncMusic();
      else ctx.resume().then(syncMusic).catch(() => {});
    },
    stopMusic() {
      musicWanted = false;
      syncMusic();
    },
    /** Hidden tab: the music pauses, and picks up again when the game is back in view. */
    setMusicPaused(paused) {
      musicPaused = Boolean(paused);
      syncMusic();
    },
    /** 'workshop': the lesson's softer music with a quiet site ambience; 'site': the full groove. */
    setMusicMode(mode) {
      musicMode = mode === 'workshop' ? 'workshop' : 'site';
      music?.setMode(musicMode);
    },
    get musicMode() {
      return musicMode;
    },
    /** For the QA scripts: is music being scheduled right now? */
    get musicPlaying() {
      return Boolean(music?.playing);
    },
    toggleMuted() {
      this.setMuted(!muted);
      return muted;
    },
    onMuteChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
