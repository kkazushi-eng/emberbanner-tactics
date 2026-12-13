// audio.js — fully synthesized sound for Emberbanner. No audio files:
// every effect is an oscillator/noise envelope, and the music is a slow
// modal pad with a wandering plucked line, generated note by note.
// The context only starts after a user gesture (browser policy), and M
// mutes everything. Screenshot staging never starts audio.

let ctx = null;
let master = null;
let musicGain = null;
let muted = false;
let musicTimer = null;
let step = 0;

// A minor-ish modal progression: Am — F — C — G, one bar each, low and slow.
const CHORDS = [
  [110.0, 164.8, 261.6, 329.6],
  [87.3, 130.8, 174.6, 261.6],
  [130.8, 196.0, 261.6, 329.6],
  [98.0, 146.8, 196.0, 293.7],
];
const MELODY = [440, 0, 523.3, 659.3, 0, 587.3, 523.3, 0, 349.2, 0, 440, 523.3, 0, 392, 329.6, 0,
                523.3, 0, 659.3, 783.99, 0, 659.3, 587.3, 0, 493.9, 0, 587.3, 493.9, 440, 0, 0, 0];

export function setMuted(value) {
  muted = !!value;
  if (master) master.gain.value = muted ? 0 : 0.9;
  return muted;
}
export function isMuted() { return muted; }

export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  // A gentle echo gives the field a sense of space.
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.27;
  const feedback = ctx.createGain(); feedback.gain.value = 0.24;
  const wet = ctx.createGain(); wet.gain.value = 0.16;
  master.connect(ctx.destination);
  master.connect(delay); delay.connect(feedback); feedback.connect(delay);
  delay.connect(wet); wet.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0.34;
  musicGain.connect(master);
  scheduleMusic();
}

function tone({ freq, end, type = 'sine', dur = 0.2, vol = 0.2, when = 0, dest = null }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain); gain.connect(dest || master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noise({ dur = 0.2, vol = 0.2, when = 0, freq = 1200, q = 0.7, type = 'bandpass' }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + when;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(t0);
}

function scheduleMusic() {
  if (!ctx || musicTimer) return;
  const tick = () => {
    if (!ctx) return;
    const bar = Math.floor(step / 8) % CHORDS.length;
    if (step % 8 === 0) {
      // Pad: the whole chord, slow attack, one bar long.
      for (const freq of CHORDS[bar]) {
        const t0 = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle'; osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(0.055, t0 + 0.9);
        gain.gain.linearRampToValueAtTime(0.0001, t0 + 3.4);
        osc.connect(gain); gain.connect(musicGain);
        osc.start(t0); osc.stop(t0 + 3.5);
      }
      tone({ freq: CHORDS[bar][0] / 2, type: 'sine', dur: 3.2, vol: 0.11, dest: musicGain });
    }
    const note = MELODY[step % MELODY.length];
    if (note) tone({ freq: note, type: 'triangle', dur: 0.85, vol: 0.075, dest: musicGain });
    step++;
    musicTimer = setTimeout(tick, 425);
  };
  tick();
}

export const sfx = {
  select() { tone({ freq: 660, end: 880, type: 'triangle', dur: 0.09, vol: 0.08 }); },
  move() { noise({ dur: 0.14, vol: 0.05, freq: 500, type: 'lowpass' }); },
  step() { noise({ dur: 0.05, vol: 0.035, freq: 340, type: 'lowpass' }); },
  sword() { noise({ dur: 0.16, vol: 0.16, freq: 2600, q: 2 }); tone({ freq: 190, end: 70, type: 'square', dur: 0.12, vol: 0.06 }); },
  bow() { tone({ freq: 900, end: 240, type: 'sawtooth', dur: 0.16, vol: 0.045 }); noise({ dur: 0.1, vol: 0.06, freq: 1800 }); },
  fire() { noise({ dur: 0.5, vol: 0.2, freq: 700, q: 0.5, type: 'lowpass' }); tone({ freq: 140, end: 45, type: 'sawtooth', dur: 0.45, vol: 0.09 }); },
  heal() { [523.3, 659.3, 784].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.5, vol: 0.07, when: i * 0.09 })); },
  shield() { tone({ freq: 320, end: 520, type: 'triangle', dur: 0.3, vol: 0.09 }); },
  hit() { noise({ dur: 0.12, vol: 0.17, freq: 900 }); tone({ freq: 130, end: 60, type: 'square', dur: 0.14, vol: 0.08 }); },
  crit() { noise({ dur: 0.28, vol: 0.24, freq: 1400 }); tone({ freq: 880, end: 220, type: 'sawtooth', dur: 0.3, vol: 0.09 }); },
  miss() { noise({ dur: 0.14, vol: 0.07, freq: 3000, q: 3 }); },
  death() { tone({ freq: 220, end: 40, type: 'triangle', dur: 0.7, vol: 0.14 }); noise({ dur: 0.5, vol: 0.1, freq: 400, type: 'lowpass' }); },
  trap() { tone({ freq: 1200, end: 300, type: 'square', dur: 0.14, vol: 0.07 }); noise({ dur: 0.1, vol: 0.12, freq: 2000 }); },
  buff() { [392, 523.3].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.4, vol: 0.08, when: i * 0.1 })); },
  turn() { tone({ freq: 523.3, type: 'triangle', dur: 0.16, vol: 0.06 }); tone({ freq: 784, type: 'triangle', dur: 0.22, vol: 0.05, when: 0.08 }); },
  victory() { [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.8, vol: 0.1, when: i * 0.16 })); },
  defeat() { [392, 329.6, 261.6, 196].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.9, vol: 0.1, when: i * 0.22 })); },
  levelup() { [659.3, 784, 987.8, 1318.5].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.6, vol: 0.08, when: i * 0.1 })); },
  error() { tone({ freq: 160, end: 120, type: 'square', dur: 0.14, vol: 0.06 }); },
};
