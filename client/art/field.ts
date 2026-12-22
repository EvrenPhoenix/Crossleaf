/**
 * A small darkroom. Scenes are painted as light, from 0 (black) to 1 (paper), on a coarse grid. Each cell also says
 * which of two inks it is printed in. `develop` then turns light into six flat colours with an ordered 8 by 8 Bayer
 * screen, the way a two-plate print would, so the same scene follows the page's palette.
 */
export type Ink = 0 | 1;
export const BLACK: Ink = 0;
export const BLUE: Ink = 1;

const BAYER = (() => {
  let m = [[0]];
  while (m.length < 8) {
    const n = m.length;
    m = Array.from({ length: n * 2 }, (_, y) =>
      Array.from({ length: n * 2 }, (_, x) => 4 * m[y % n]![x % n]! + [[0, 2], [3, 1]][y < n ? 0 : 1]![x < n ? 0 : 1]!),
    );
  }
  return m.map((row) => row.map((v) => (v + 0.5) / 64));
})();

export type Tone = number | null | undefined;

export class Field {
  readonly light: Float32Array;
  readonly ink: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.light = new Float32Array(w * h).fill(1);
    this.ink = new Uint8Array(w * h);
  }
  copy(from: Field) {
    this.light.set(from.light);
    this.ink.set(from.ink);
  }
  at(x: number, y: number): number {
    return this.light[(y | 0) * this.w + (x | 0)] ?? 0;
  }
  dot(x: number, y: number, light: number, ink: Ink = BLACK) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.light[y * this.w + x] = light;
    this.ink[y * this.w + x] = ink;
  }
  /** Paints wherever the function gives a tone, and leaves the rest alone. */
  wash(tone: (x: number, y: number) => Tone, ink: Ink = BLACK, x0 = 0, y0 = 0, x1 = this.w, y1 = this.h) {
    for (let y = Math.max(0, y0 | 0); y < Math.min(this.h, y1); y++) {
      for (let x = Math.max(0, x0 | 0); x < Math.min(this.w, x1); x++) {
        const v = tone(x, y);
        if (typeof v === 'number') this.dot(x, y, v, ink);
      }
    }
  }
  box(x: number, y: number, w: number, h: number, light: number, ink: Ink = BLACK) {
    this.wash(() => light, ink, x, y, x + w, y + h);
  }
  disc(cx: number, cy: number, r: number, light: number, ink: Ink = BLACK) {
    this.wash((x, y) => (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r ? light : null), ink, cx - r - 1, cy - r - 1, cx + r + 2, cy + r + 2);
  }
  line(x0: number, y0: number, x1: number, y1: number, light: number, ink: Ink = BLACK) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.dot(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), light, ink);
  }
  /** Adds light around a point without changing the ink. */
  glow(cx: number, cy: number, r: number, strength: number) {
    for (let y = Math.max(0, cy - r) | 0; y < Math.min(this.h, cy + r); y++) {
      for (let x = Math.max(0, cx - r) | 0; x < Math.min(this.w, cx + r); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
        const i = y * this.w + x;
        if (d < 1) this.light[i] = Math.min(1, this.light[i]! + strength * (1 - d) ** 2);
      }
    }
  }
}

/** Six flat colours: two shared ends, and two middle tones for each ink. */
export interface Plates {
  black: number[][];
  blue: number[][];
}

export function develop(f: Field, plates: Plates, out: Uint8ClampedArray) {
  // Whole pixels at a time, in the byte order the machine uses.
  const little = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const pack = ([r = 0, g = 0, b = 0]: number[]) => (little ? (255 << 24) | (b << 16) | (g << 8) | r : (r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
  const ramps = [plates.black.map(pack), plates.blue.map(pack)];
  const pixels = new Uint32Array(out.buffer, out.byteOffset, f.w * f.h);
  for (let y = 0, i = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++, i++) {
      const v = Math.min(0.9999, Math.max(0, f.light[i]!)) * 3;
      const step = v | 0;
      pixels[i] = ramps[f.ink[i]!]![step + (v - step > BAYER[y & 7]![x & 7]! ? 1 : 0)]!;
    }
  }
}

/** Repeatable noise, so that a scene is the same on every visit. */
export const hash = (x: number, y = 0): number => {
  let n = Math.imul((x | 0) + 374761393, 668265263) ^ Math.imul((y | 0) + 1274126177, 461845907);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
export const noise = (x: number, seed = 0): number => {
  const i = Math.floor(x);
  const t = x - i;
  const s = t * t * (3 - 2 * t);
  return hash(i, seed) * (1 - s) + hash(i + 1, seed) * s;
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
export const ease = (t: number) => t * t * (3 - 2 * t);
