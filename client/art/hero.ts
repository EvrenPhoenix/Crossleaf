import { BLACK, BLUE, ease, type Field, hash, mix, noise } from './field';

/**
 * The front page's picture: from inside a stone doorway, a road divides at a fingerpost and somebody has stopped
 * there. In Ink the same place is seen by moonlight.
 */
export const HERO = { w: 176, h: 132 };
const CX = 88;
const ARCH = { r: 60, y: 73 };
const HORIZON = 70;
const FORK = 101;
const LAMP = { x: 82, y: 106 };

const through = (x: number, y: number, r = ARCH.r) => (y >= ARCH.y ? Math.abs(x + 0.5 - CX) < r : Math.hypot(x + 0.5 - CX, y + 0.5 - ARCH.y) < r) && y < 123;
const far = (x: number) => HORIZON - 7 - noise(x / 19, 3) * 9 - noise(x / 6, 4) * 2;
const near = (x: number) => HORIZON + 1 - noise(x / 24, 8) * 5 + Math.max(0, x - 92) * 0.16;
const shore = (x: number) => HORIZON + 9 - Math.max(0, x - 84) * 0.02 + noise(x / 9, 12) * 2;

export function paintHero(f: Field, night: boolean) {
  const sun = night ? { x: 110, y: 34, r: 7.5 } : { x: 98, y: 55, r: 11 };

  // Sky, brightest around the sun or moon, with long flat clouds.
  f.wash((x, y) => {
    const d = Math.hypot((x - sun.x) * 0.8, y - sun.y);
    const band = noise(x / 26 + y * 0.35, 40 + ((y / 4) | 0)) * noise(x / 9, 60 + ((y / 3) | 0));
    if (night) return 0.09 + 0.3 * Math.max(0, 1 - d / 46) ** 1.6 + ((y / HORIZON) ** 3) * 0.3 + (band > 0.5 ? 0.1 : 0);
    return Math.min(d < sun.r + 4 ? 0.8 : 0.95, 0.42 + 0.55 * Math.max(0, 1 - d / 80) + (band > 0.44 ? 0.2 : 0));
  }, BLUE, 0, 0, f.w, HORIZON + 12);
  if (night) {
    for (let i = 0; i < 46; i++) {
      const [x, y] = [28 + hash(i, 1) * 120, 8 + hash(i, 2) * 44];
      if (Math.hypot(x - sun.x, y - sun.y) > 16) f.dot(x, y, hash(i, 3) > 0.35 ? 1 : 0.6, BLUE);
    }
  }
  f.disc(sun.x, sun.y, sun.r, 1);
  if (night) {
    f.disc(sun.x - 2, sun.y - 1, 1.6, 0.8);
    f.disc(sun.x + 3, sun.y + 2, 1.2, 0.8);
  }

  // Far hills, then the sea with the light lying across it.
  f.wash((x, y) => (y > far(x) ? mix(night ? 0.26 : 0.52, night ? 0.36 : 0.7, (y - far(x)) / 12) : null), BLUE, 0, 48, f.w, HORIZON + 12);
  f.wash((x, y) => (y > HORIZON - 2 && x > 80 ? seaLight(x, y, 0, night, sun.x) : null), BLUE, 0, HORIZON - 2, f.w, HORIZON + 14);

  // A headland and its lighthouse.
  f.wash((x, y) => (y > HORIZON - 1 - ((x - 118) / 6) * 1.2 - noise(x / 4, 5) * 2 ? (night ? 0 : 0.334) : null), BLACK, 119, 56, f.w, HORIZON + 1);
  f.box(131, 46, 4, 18, night ? 0.5 : 0.96);
  f.box(134, 46, 1, 18, night ? 0.2 : 0.5);
  f.box(131, 52, 4, 3, night ? 0.12 : 0.3, BLUE);
  f.box(130, 45, 6, 1, 0);
  f.box(131, 42, 4, 3, night ? 1 : 0.7);
  f.box(131, 41, 4, 1, 0);
  f.dot(132, 40, 0);
  f.dot(133, 40, 0);

  // The near ground, with furrows running to the horizon.
  f.wash((x, y) => {
    const edge = x < 88 ? near(x) : shore(x);
    if (y < edge) return null;
    const depth = (y - HORIZON) / (f.h - HORIZON);
    if (y < edge + 1) return night ? 0 : 0.334;
    // Flat tone, cut with furrows that run together at the horizon, and darker towards the door.
    const run = Math.abs((((x - CX) / (0.35 + depth) / 9) % 1 + 1) % 1 - 0.5);
    const cut = run < 0.09 + depth * 0.06;
    const shade = Math.max(0, depth - 0.55) * 0.9;
    return night ? (cut ? 0 : 0.334 - shade * 0.5) : (cut ? 0.334 : 0.667) - shade;
  }, BLACK, 0, HORIZON - 6);

  // A house at the end of the left-hand road, among poplars.
  const dark = 0;
  for (const [x, top, r] of [[33, 47, 2.6], [39, 43, 3], [45, 50, 2.2], [66, 55, 2]] as const) {
    f.wash((px, py) => {
      const t = (py - top) / (HORIZON + 4 - top);
      const lit = px > x + 1 ? 0.334 : 0;
      return t >= 0 && t <= 1 && Math.abs(px - x) <= r * Math.sin(Math.PI * Math.min(0.98, t * 0.75 + 0.12)) + hash(px, py) * 0.7 ? dark + (night ? 0 : lit) : null;
    }, BLACK, x - 5, top, x + 6, HORIZON + 5);
  }
  f.wash((x, y) => (y >= 57 + Math.abs(x - 55) * 0.62 ? 0.04 : null), BLACK, 48, 56, 63, 62);
  f.box(49, 61, 13, 11, night ? 0.334 : 1);
  f.box(57, 61, 5, 11, night ? 0.17 : 0.667);
  f.box(51, 64, 3, 3, night ? 1 : 0.05);
  f.box(58, 66, 3, 6, night ? 0.02 : 0.06);
  f.box(58, 54, 2, 5, 0.04);

  // The road, and the two it becomes.
  const road = night ? 0.62 : 1;
  const lay = (cx: number, y: number, half: number) => {
    for (let x = Math.floor(cx - half); x <= cx + half; x++) {
      const e = Math.abs(x + 0.5 - cx) / half;
      f.dot(x, y, e > 1 - 1 / half ? 0 : (hash(x, y) > 0.95 ? road - 0.334 : road) - (e > 0.7 ? 0.1 : 0));
    }
  };
  for (let y = FORK + 3; y > HORIZON + 3; y--) {
    const s = (FORK + 3 - y) / (FORK - HORIZON);
    lay(CX - 34 * ease(s) - Math.sin(s * 6) * 3 * s, y, mix(9, 1.4, s ** 0.7));
    if (y > HORIZON + 10) lay(CX + 46 * ease(s * 0.98) + Math.sin(s * 5) * 2, y, mix(9, 1.5, s ** 0.7));
  }
  for (let y = FORK; y < f.h; y++) lay(CX + Math.sin((y - FORK) / 9) * 1.5, y, mix(10, 31, (y - FORK) / 26));
  // Grass in the angle between them.
  for (let i = 0; i < 110; i++) {
    const x = 28 + hash(i, 21) * 120;
    const y = HORIZON + 12 + hash(i, 22) * 40;
    if (f.at(x, y) < 0.7) f.line(x, y, x + (hash(i, 23) > 0.5 ? 1 : 0), y - 1 - hash(i, 24) * 2, night ? 0.334 : hash(i, 25) > 0.3 ? 0 : 1);
  }

  // The fingerpost.
  f.box(CX - 1, 70, 3, 31, 0.02);
  f.box(CX + 1, 72, 1, 28, night ? 0.6 : 0.55);
  const arm = (x: number, y: number, dir: 1 | -1) => {
    for (let i = 0; i < 20; i++) {
      const tip = Math.max(0, i - 16);
      for (let j = tip - 1; j <= 6 - tip + 0; j++) f.dot(x + dir * i, y + j, j === tip - 1 || j === 6 - tip || i === 19 ? 0 : night ? 0.667 : 1);
    }
    for (let i = 3; i < 15; i++) if (hash(i, y) > 0.28) f.dot(x + dir * i, y + 2 + (hash(i, y + 1) > 0.5 ? 1 : 0), 0.05);
  };
  arm(CX - 1, 74, -1);
  arm(CX + 2, 83, 1);
  f.wash((x, y) => (Math.abs(x - CX) <= y - 68 ? 0 : null), BLACK, CX - 2, 68, CX + 3, 71);

  // Somebody deciding, with their back to us and a long shadow.
  const px = 73;
  for (let i = 0; i < 15; i++) f.line(px - 1 - i * 0.7, 119 + i * 0.25, px + 5 - i * 0.6, 119 + i * 0.25, night ? 0.334 : 0.667);
  f.disc(px + 2.5, 95, 2.4, 0.02);
  f.box(px - 1, 93, 8, 1, 0);
  f.box(px + 1, 91, 4, 2, 0);
  f.wash((x, y) => {
    const t = (y - 97) / 16;
    const half = mix(2.6, 4.6, t);
    return Math.abs(x + 0.5 - px - 2.6) < half ? (x === px + 5 && y > 98 ? 0.334 : 0) : null;
  }, BLACK, px - 4, 97, px + 10, 113);
  f.box(px, 113, 2, 7, 0);
  f.box(px + 4, 113, 2, 7, 0);
  f.line(px + 6, 100, LAMP.x, 103, 0.02);

  // The doorway. Its inner face catches the light; the wall around it does not.
  f.wash((x, y) => {
    if (through(x, y)) return null;
    const dx = x + 0.5 - CX;
    const dy = y + 0.5 - ARCH.y;
    const r = y >= ARCH.y ? Math.abs(dx) : Math.hypot(dx, dy);
    const along = y >= ARCH.y ? y - ARCH.y : (Math.atan2(-dy, Math.abs(dx)) * ARCH.r);
    if (y >= 123) {
      // A worn step, lit from outside.
      const spill = Math.max(0, 1 - Math.abs(dx) / 66);
      if (y < 125) return Math.abs(dx) < ARCH.r + 6 ? (night ? 0.5 : 1) : 0;
      return y === 125 ? 0 : spill * (night ? 0.3 : 0.75) * (1 - (y - 125) / 9);
    }
    if (r < ARCH.r + 9) {
      // The face of the arch: a bright edge, a flat tone, then one dark line, with a joint between each stone.
      const joint = Math.abs(along % 14) < 1;
      if (r < ARCH.r + 1.2) return joint ? 0 : night ? (dx < 0 ? 0.667 : 0.334) : 1;
      if (r < ARCH.r + 7) return joint ? 0 : night ? (dx < 0 ? 0.334 : 0.17) : dx < 0 ? 0.667 : 0.5;
      return 0;
    }
    // The wall is almost all ink. Each course shows only the light along its upper edge.
    const course = Math.floor(y / 10);
    const across = x + (course % 2) * 11;
    if (y % 10 === 0 || across % 22 === 0) return 0;
    const lip = y % 10 === 1 || across % 22 === 1;
    return lip ? (night ? 0.2 : 0.334) : hash((across / 22) | 0, course) > 0.72 && hash(x, y) > 0.8 ? 0.334 : 0;
  }, BLACK);
  // Ivy, over one shoulder of the arch.
  for (let i = 0; i < 260; i++) {
    const t = hash(i, 31);
    const a = 2.15 + t * 0.95;
    const r = ARCH.r + 2 + hash(i, 32) * 12 * (1 - t * 0.5) - 5 * hash(i, 33);
    const [x, y] = [CX + Math.cos(a) * r, ARCH.y - Math.sin(a) * r + t * 10 * hash(i, 34)];
    f.box(x, y, 2, 1, hash(i, 35) > 0.55 ? (night ? 0.42 : 0.62) : 0.12, BLUE);
  }
}

function seaLight(x: number, y: number, t: number, night: boolean, sunX: number) {
  const row = y - HORIZON + 3;
  const wave = hash(((x + t * (y % 3 ? 1 : -1)) / (2 + row * 0.35)) | 0, y * 7 + ((t / 5) | 0));
  const glint = Math.max(0, 1 - Math.abs(x - sunX - Math.sin(y) * 2) / (5 + row * 1.6));
  return (night ? 0.2 : 0.55) + (wave > 0.62 ? 0.14 : 0) + glint * (wave > 0.35 ? 0.62 : 0.24);
}

/** What moves: light on the sea, the lamps, and dust in the doorway. */
export function stirHero(f: Field, still: Field, t: number, night: boolean) {
  const sunX = night ? 110 : 98;
  for (let y = HORIZON - 2; y < HORIZON + 9; y++) {
    for (let x = 84; x < 150; x++) {
      const i = y * f.w + x;
      // Only where the sea still shows, and not under the fingerpost or the headland.
      if (still.ink[i] === BLUE && through(x, y)) f.dot(x, y, seaLight(x, y, t, night, sunX), BLUE);
    }
  }
  const beat = 0.8 + 0.2 * Math.sin(t / 3) + (hash(t, 5) > 0.9 ? -0.25 : 0);
  f.glow(LAMP.x + 0.5, LAMP.y, night ? 17 : 9, (night ? 0.62 : 0.4) * beat);
  f.box(LAMP.x - 1, LAMP.y - 2, 3, 5, 0);
  f.dot(LAMP.x, LAMP.y - 1, 1);
  f.dot(LAMP.x, LAMP.y, 1);
  f.dot(LAMP.x, LAMP.y + 1, beat > 0.8 ? 1 : 0.5);
  if (t % 40 > 34 || t === 0) {
    f.box(131, 42, 4, 3, 1);
    f.glow(133, 43.5, night ? 14 : 7, night ? 0.5 : 0.25);
  }
  for (let i = 0; i < 14; i++) {
    const life = (t * (0.35 + hash(i, 51) * 0.4) + hash(i, 52) * 90) % 90;
    const x = 40 + hash(i, 53) * 96 + Math.sin(life / 9 + i) * 4;
    const y = 118 - life;
    if (through(x, y, ARCH.r - 2)) f.dot(x, y, life > 80 || life < 6 ? 0.7 : 1, BLUE);
  }
}
