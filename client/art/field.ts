/**
 * A small darkroom. Scenes are painted on a coarse grid. Each cell holds an ink and a tone: a tone of 2 is the third
 * colour of that ink's ramp, and 2.5 is an even mixture of the third and fourth, made with an ordered 8 by 8 Bayer
 * screen. Whole tones are flat and crisp, so shapes stay clean and only light is ever screened.
 */
export type Ink = 0 | 1 | 2;
export const LAND = 0;
export const SKY = 1;
export const GOLD = 2;

export const BAYER = (() => {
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

/** A grid of cells. Everything is placed by its position in the scene, and `left` and `top` say where the grid starts. */
export class Field {
  readonly tone: Float32Array;
  readonly ink: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    readonly left = 0,
    readonly top = 0,
  ) {
    this.tone = new Float32Array(w * h);
    this.ink = new Uint8Array(w * h);
  }
  copy(from: Field) {
    this.tone.set(from.tone);
    this.ink.set(from.ink);
  }
  /** The cell at a place in the scene, or -1 outside the grid. */
  cell(x: number, y: number): number {
    const [cx, cy] = [Math.floor(x) - this.left, Math.floor(y) - this.top];
    return cx < 0 || cy < 0 || cx >= this.w || cy >= this.h ? -1 : cy * this.w + cx;
  }
  dot(x: number, y: number, tone: number, ink: Ink = LAND) {
    const i = this.cell(x, y);
    if (i < 0) return;
    this.tone[i] = tone;
    this.ink[i] = ink;
  }
  /** Paints wherever the function gives a tone, and leaves the rest alone. */
  wash(tone: (x: number, y: number) => Tone, ink: Ink = LAND, x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity) {
    for (let y = Math.max(this.top, Math.floor(y0)); y < Math.min(this.top + this.h, y1); y++) {
      for (let x = Math.max(this.left, Math.floor(x0)); x < Math.min(this.left + this.w, x1); x++) {
        const v = tone(x, y);
        if (typeof v === 'number') this.dot(x, y, v, ink);
      }
    }
  }
  box(x: number, y: number, w: number, h: number, tone: number, ink: Ink = LAND) {
    this.wash(() => tone, ink, x, y, x + w, y + h);
  }
  line(x0: number, y0: number, x1: number, y1: number, tone: number, ink: Ink = LAND) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.dot(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), tone, ink);
  }
  /** A picture drawn by hand, one letter to a cell. Letters missing from the key are left clear. */
  stamp(rows: readonly string[], x: number, y: number, key: Record<string, readonly [number, Ink]>) {
    rows.forEach((row, j) => [...row].forEach((c, i) => key[c] && this.dot(x + i, y + j, ...key[c]!)));
  }
  /**
   * Lamplight. It turns cells gold through the same screen, and pale things catch more of it than dark ones, so the
   * light falls on the scene and does not float in front of it.
   */
  lamp(cx: number, cy: number, rx: number, ry: number, strength: number, top: Record<Ink, number>) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const i = this.cell(x, y);
        const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (i < 0 || d >= 1) continue;
        const pale = this.tone[i]! / top[this.ink[i] as Ink];
        const lit = strength * (1 - d) ** 1.5 * (0.7 + pale * 2.6);
        if (lit > 0.25 + BAYER[(y - this.top) & 7]![(x - this.left) & 7]! * 0.75) {
          this.ink[i] = GOLD;
          this.tone[i] = Math.min(top[GOLD], lit);
        }
      }
    }
  }
}

/** One ramp of flat colours for each ink, from dark to pale. A ramp may have any number of steps. */
export type Plates = Record<Ink, number[][]>;

export function develop(f: Field, plates: Plates, out: Uint8ClampedArray) {
  // Whole pixels at a time, in the byte order the machine uses.
  const little = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const pack = ([r = 0, g = 0, b = 0]: number[]) => (little ? (255 << 24) | (b << 16) | (g << 8) | r : (r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
  const ramps = [plates[LAND].map(pack), plates[SKY].map(pack), plates[GOLD].map(pack)];
  const pixels = new Uint32Array(out.buffer, out.byteOffset, f.w * f.h);
  for (let y = 0, i = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++, i++) {
      const ramp = ramps[f.ink[i]!]!;
      const v = Math.min(ramp.length - 1, Math.max(0, f.tone[i]!));
      const step = v | 0;
      pixels[i] = ramp[v - step > BAYER[y & 7]![x & 7]! ? step + 1 : step]!;
    }
  }
}

/** Repeatable chance, so that a scene is the same on every visit. */
export const hash = (x: number, y = 0): number => {
  let n = Math.imul((x | 0) + 374761393, 668265263) ^ Math.imul((y | 0) + 1274126177, 461845907);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
export const ease = (t: number) => t * t * (3 - 2 * t);
/** Chance, smoothed along a line: from 0 to 1, changing about once every whole number. */
export const drift = (x: number, seed = 0) => mix(hash(Math.floor(x), seed), hash(Math.floor(x) + 1, seed), ease(x - Math.floor(x)));
