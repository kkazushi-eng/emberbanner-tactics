// rng.js — deterministic seeded random number generation for Emberbanner.
//
// Every combat roll, AI tie-break and decorative scatter in a battle draws
// from one seeded stream, so a battle is fully reproducible from its seed
// (shown on the briefing screen and settable with ?seed=). Screenshot
// staging uses fixed seeds so the staged scenes render identically forever.

/** Hash a string or number seed into a 32-bit integer (xmur3-style). */
export function hashSeed(seed) {
  const s = String(seed ?? 'emberbanner');
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32: tiny, fast, good-enough distribution for game rolls. */
export class Rng {
  constructor(seed) {
    this.state = hashSeed(seed) || 1;
    this.seedLabel = String(seed ?? 'emberbanner');
  }

  /** Next float in [0, 1). */
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [min, max] inclusive. */
  int(min, max) {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** True with probability p (0..1). */
  chance(p) {
    return this.next() < p;
  }

  /** Pick one element of an array. */
  pick(arr) {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** A 0..99 roll, the classic tactics hit roll. */
  roll100() {
    return Math.floor(this.next() * 100);
  }

  /** Fork an independent stream (decorations never disturb combat rolls). */
  fork(label) {
    return new Rng(this.seedLabel + ':' + label);
  }
}

/**
 * A stateless per-tile hash used for terrain decoration: the same tile
 * always grows the same grass tufts and flowers, frame after frame.
 */
export function tileHash(x, y, salt = 0) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 7, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
