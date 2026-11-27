// Seeded RNG + deterministic 2D value noise. Same seed, same island, every run.

// Mulberry32: small, fast, good enough for terrain and mission layout.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634781) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1; // -1..1
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Value noise in [-1, 1], cell size `cell` metres.
export function valueNoise(x, z, cell, seed) {
  const fx = x / cell, fz = z / cell;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = smooth(fx - ix), tz = smooth(fz - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz);
}

// Fractal brownian motion, 4 octaves.
export function fbm(x, z, seed) {
  let v = 0, amp = 1, freq = 1, total = 0;
  for (let o = 0; o < 4; o += 1) {
    v += valueNoise(x * freq, z * freq, 900, seed + o * 101) * amp;
    total += amp; amp *= 0.5; freq *= 2.1;
  }
  return v / total;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
// Shortest signed angle difference, degrees.
export function angDiff(a, b) {
  let d = ((a - b + 540) % 360) - 180;
  return d;
}
export function deg2rad(d) { return (d * Math.PI) / 180; }
export function rad2deg(r) { return (r * 180) / Math.PI; }
