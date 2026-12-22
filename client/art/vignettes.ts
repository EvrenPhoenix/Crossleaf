import { BLACK, BLUE, type Field, hash, mix, noise } from './field';

/** Small pictures for entries, headings and empty pages. Each is a place where somebody might have to decide. */
export const SMALL = { w: 72, h: 48 };
type Paint = (f: Field, night: boolean) => void;

/** Evening sky with a low sun, or a night one with a moon. */
function sky(f: Field, night: boolean, sun: { x: number; y: number; r: number }, base: number, to = f.h) {
  f.wash((x, y) => {
    const d = Math.hypot(x - sun.x, y - sun.y);
    const cloud = noise(x / 13 + y * 0.4, 70 + ((y / 3) | 0) + base) > 0.68;
    return night ? 0.12 + 0.34 * Math.max(0, 1 - d / 30) + (y / to) * 0.16 : Math.min(d < sun.r + 3 ? 0.8 : 0.95, 0.5 + 0.42 * Math.max(0, 1 - d / 44) + (cloud ? 0.24 : 0));
  }, BLUE, 0, 0, f.w, to);
  if (night) for (let i = 0; i < 16; i++) f.dot(hash(i, base) * f.w, hash(i, base + 1) * to * 0.75, 1, BLUE);
  f.disc(sun.x, sun.y, sun.r, 1);
}
function water(f: Field, night: boolean, top: number, sunX: number, bottom = f.h) {
  f.wash((x, y) => {
    const row = y - top;
    const wave = hash((x / (2 + row * 0.3)) | 0, y * 5);
    const glint = Math.abs(x - sunX - Math.sin(y * 1.7) * 2) < 2.5 + row * 0.55;
    return (night ? 0.2 : 0.55) + (wave > 0.6 ? 0.14 : 0) + (glint && wave > 0.3 ? 0.5 : 0);
  }, BLUE, 0, top, f.w, bottom);
}

const crossroads: Paint = (f, night) => {
  sky(f, night, { x: 52, y: 15, r: 5 }, 3, 30);
  f.wash((x, y) => (y > 23 - noise(x / 9, 6) * 7 ? (night ? 0.334 : 0.667) : null), BLUE, 0, 12, f.w, 32);
  f.wash((x, y) => {
    if (y < 29) return null;
    const run = (((x - 36) / (0.3 + (y - 28) / 20) / 6) % 1 + 1) % 1;
    return run < 0.18 ? (night ? 0 : 0.334) : night ? 0.334 : 0.667;
  });
  for (let y = 30; y < 48; y++) {
    const s = (48 - y) / 18;
    for (const dir of [-1, 1]) {
      const cx = 36 + dir * 30 * Math.max(0, s - 0.28) ** 1.4 * 1.5;
      const half = mix(11, 1, s ** 0.6);
      f.wash((x) => (Math.abs(x + 0.5 - cx) < half ? (night ? 0.667 : 1) : null), BLACK, cx - half - 1, y, cx + half + 1, y + 1);
    }
  }
  f.box(35, 9, 3, 33, 0);
  f.box(37, 11, 1, 30, night ? 0.667 : 0.334);
  const arm = (x: number, y: number, dir: number) => {
    for (let i = 0; i < 16; i++) {
      const tip = Math.max(0, i - 12);
      for (let j = tip - 1; j <= 6 - tip; j++) f.dot(x + dir * i, y + j, j === tip - 1 || j === 6 - tip ? 0 : night ? 0.667 : 1);
    }
    for (let i = 2; i < 12; i++) {
      if (i % 4) f.dot(x + dir * i, y + 2, 0);
      if (i > 3 && i < 9 && i % 3) f.dot(x + dir * i, y + 4, night ? 0 : 0.334);
    }
  };
  arm(35, 12, -1);
  arm(38, 21, 1);
};

const sea: Paint = (f, night) => {
  const sun = { x: 53, y: night ? 11 : 21, r: night ? 4 : 6 };
  sky(f, night, sun, 9, 28);
  f.wash((x, y) => (y > 26 - Math.max(0, 14 - Math.abs(x - 12)) * 0.6 - noise(x / 4, 2) * 2 ? (night ? 0.17 : 0.5) : null), BLUE, 0, 14, 34, 28);
  water(f, night, 27, sun.x);
  // A small ferry with its lights on.
  f.wash((x, y) => (x > 12 + (y - 29) * 0.7 && x < 48 - (y - 29) * 1.1 ? 0 : null), BLACK, 11, 29, 49, 35);
  f.box(13, 29, 33, 1, night ? 0.667 : 1);
  f.box(19, 22, 19, 7, night ? 0.334 : 1);
  f.box(19, 22, 19, 1, 0);
  f.box(37, 22, 1, 7, 0);
  f.box(19, 22, 1, 7, 0);
  for (let x = 22; x < 36; x += 4) f.box(x, 24, 2, 3, night ? 1 : 0);
  f.box(22, 18, 9, 4, 0);
  f.box(23, 19, 7, 2, night ? 1 : 0.667);
  f.box(32, 14, 4, 8, 0);
  f.box(32, 16, 4, 2, 0.334, BLUE);
  for (let i = 0; i < 20; i++) f.box(33 - i * 0.9 - hash(i, 3) * 2, 13 - i * 0.35 - hash(i, 4) * 2, 2, 1, night ? 0.334 : 0.667);
  f.wash((x, y) => (hash((x / 3) | 0, y) > 0.45 ? 1 : null), BLUE, 8, 35, 42, 37);
};

const pump: Paint = (f, night) => {
  sky(f, night, { x: 60, y: 8, r: 4 }, 14, 34);
  // A terrace running away to the right.
  f.wash((x, y) => {
    const top = 4 + x * 0.32;
    const foot = 40 - x * 0.12;
    if (x > 50 || y < top || y > foot) return null;
    const t = (y - top) / (foot - top);
    const col = (x * (1 + x * 0.006)) % 12;
    if (t < 0.07) return 0;
    const door = t > 0.7 && col > 7.5 && col < 10.5;
    const pane = ((t > 0.17 && t < 0.36) || (t > 0.48 && t < 0.64)) && ((col > 2 && col < 5) || (col > 7 && col < 10));
    if (door) return 0;
    if (pane) return night ? (hash((x / 6) | 0, (t * 3) | 0) > 0.5 ? 1 : 0) : 0;
    return y % 3 === 0 ? (night ? 0 : 0.334) : night ? 0.17 : 0.667;
  });
  f.wash((x, y) => {
    if (y < 40 - Math.min(50, x) * 0.12) return null;
    return (y % 4 === 0 || (x + ((y / 4) | 0) * 4) % 9 === 0) ? (night ? 0 : 0.334) : night ? 0.334 : 1;
  });
  // The pump itself, with its handle and trough.
  f.box(43, 14, 9, 29, 0);
  f.box(45, 16, 2, 25, night ? 0.667 : 0.334);
  f.wash((x, y) => (Math.abs(x - 47) <= y - 9 ? 0 : null), BLACK, 42, 9, 53, 14);
  f.box(46, 7, 3, 3, 0);
  f.line(51, 17, 58, 15, 0);
  f.line(51, 18, 58, 16, 0);
  f.box(57, 16, 2, 14, 0);
  f.box(36, 21, 8, 3, 0);
  f.box(36, 24, 3, 3, 0);
  for (let y = 27; y < 38; y++) if (y % 4 !== 1) f.dot(37, y, night ? 1 : 0.334, BLUE);
  f.box(31, 38, 12, 6, 0);
  f.box(32, 38, 10, 1, 0.667, BLUE);
  f.box(40, 43, 15, 3, 0);
};

const street: Paint = (f, night) => {
  sky(f, night, { x: 14, y: 9, r: 4 }, 21, 34);
  for (const [x, w, top] of [[0, 15, 19], [15, 12, 13], [27, 9, 18], [36, 14, 15], [50, 9, 20], [59, 13, 12]] as const) {
    f.wash((px, py) => (py > top + Math.max(0, Math.abs(px + 0.5 - x - w / 2) - 2) * 0.55 ? (px === x + w - 1 ? 0 : 0.334) : null), night ? BLACK : BLUE, x, top, x + w, 38);
    f.box(x + w - 4, top - 2, 2, 5, 0.334, night ? BLACK : BLUE);
    for (let wy = top + 8; wy < 33; wy += 6) for (let wx = x + 3; wx < x + w - 3; wx += 4) f.box(wx, wy, 2, 3, hash(wx, wy) > (night ? 0.45 : 0.75) ? 1 : 0);
  }
  f.wash((_x, y) => (y >= 37 ? (y === 37 ? 0 : night ? 0.17 : 0.667) : null));
  // One lamp, and what it shows of the road.
  const pool = (x: number, y: number) => Math.hypot((x - 40) / 3.2, y - 44);
  f.wash((x, y) => (pool(x, y) < 7.5 ? 1 : pool(x, y) < 9.5 ? (night ? 0.5 : 0.85) : null), BLACK, 0, 38);
  f.wash((x, y) => {
    const d = Math.hypot(x - 52, (y - 13) * 1.1);
    return d < 6 ? 1 : d < 12 ? 1 - (d - 6) / (night ? 9 : 16) : null;
  }, BLUE, 34, 0, 70, 30);
  f.box(51, 17, 3, 26, 0);
  f.box(53, 19, 1, 22, night ? 0.667 : 0.334);
  f.box(50, 39, 5, 5, 0);
  f.box(49, 9, 7, 8, 0);
  f.box(50, 11, 5, 5, 1);
  f.box(50, 7, 5, 2, 0);
  f.box(48, 19, 9, 1, 0);
  // A listener in a long coat, ear to a rod.
  f.disc(28.5, 22.5, 2.8, 0);
  f.box(25, 20, 8, 1, 0);
  f.wash((x, y) => (Math.abs(x + 0.5 - 27) < mix(2.6, 4.6, (y - 26) / 14) ? 0 : null), BLACK, 18, 26, 38, 41);
  f.box(30, 28, 1, 12, 0.667);
  f.line(33, 21, 39, 45, night ? 0.667 : 1);
  f.box(25, 41, 2, 4, 0);
  f.box(29, 41, 2, 4, 0);
  f.line(32, 21, 38, 45, 0);
  f.line(28, 29, 34, 30, 0);
};

const desk: Paint = (f, night) => {
  f.wash((x) => (x % 6 === 0 ? (night ? 0 : 0.5) : night ? 0.1 : 0.667));
  // A tall window on the left, evening outside.
  f.box(6, 3, 24, 27, 0);
  f.wash((_x, y) => (night ? 0.17 + y / 90 : 0.62 + y / 80), BLUE, 8, 5, 28, 28);
  f.wash((x, y) => (y > 20 - noise(x / 4, 7) * 7 ? (night ? 0 : 0.334) : null), BLUE, 8, 8, 28, 28);
  if (night) f.disc(22, 9, 2.6, 1);
  f.box(17, 5, 2, 23, 0);
  f.box(8, 15, 20, 1, 0);
  f.box(4, 30, 28, 2, night ? 0.334 : 1);
  // A lamp, papers and a cup on the table.
  f.glow(50, 21, 25, night ? 0.75 : 0.34);
  f.wash((x, y) => (Math.abs(x + 0.5 - 50) < 3 + (y - 9) * 0.85 ? (x < 47 ? 0.667 : 0.334) : null), BLUE, 38, 9, 62, 18);
  f.box(41, 18, 19, 1, 0);
  f.box(43, 19, 15, 1, 1);
  f.box(49, 20, 2, 14, 0);
  f.box(45, 33, 10, 2, 0);
  f.wash((_x, y) => (y === 35 ? (night ? 0.667 : 1) : y > 35 ? 0 : null));
  f.wash((x, y) => (Math.abs(x - 50) < 21 - (y - 36) * 2 ? 0.334 : null), BLACK, 0, 37, f.w, 41);
  f.wash((x, y) => (x > 21 + (35 - y) && x < 39 + (35 - y) ? 1 : null), BLACK, 20, 32, 44, 35);
  f.line(26, 33, 37, 33, 0.334);
  f.box(62, 29, 6, 6, 0);
  f.box(63, 30, 4, 5, night ? 0.667 : 1);
  f.box(68, 31, 2, 2, 0);
};

const library: Paint = (f, night) => {
  f.wash(() => 0);
  // Shelves on either side, books in both inks.
  for (const [x0, x1] of [[2, 21], [51, 70]] as const) {
    for (let row = 0; row < 4; row++) {
      const foot = 11 + row * 11;
      f.box(x0, foot, x1 - x0, 1, night ? 0.334 : 0.667);
      for (let x = x0, i = 0; x < x1 - 1; i++) {
        const w = hash(i + row * 9, x0) > 0.6 ? 3 : 2;
        const h = 6 + ((hash(i + row * 9, x0 + 1) * 4) | 0);
        const tone = [0.334, 0.667, 1, 0.667][(hash(i, x0 + row * 5) * 4) | 0]!;
        if (x + w <= x1 && hash(i, row + x0 * 3) > 0.1) f.box(x, foot - h, w - 1, h, night ? tone - 0.334 || 0.334 : tone, hash(i, row + 40) > 0.55 ? BLUE : BLACK);
        x += w;
      }
    }
  }
  // An arched window at the end, and its light along the floor.
  const inside = (x: number, y: number, r: number) => (y > 17 ? Math.abs(x + 0.5 - 36) < r : Math.hypot(x + 0.5 - 36, y + 0.5 - 17) < r) && y < 35;
  f.wash((x, y) => (inside(x, y, 13) ? (night ? 0.334 : 1) : null));
  f.wash((x, y) => (inside(x, y, 11) ? (night ? 0.2 + y / 120 : 0.62 + y / 90) : null), BLUE);
  if (night) f.disc(40, 13, 3, 1);
  else f.disc(36, 22, 5, 1);
  f.wash((x, y) => (inside(x, y, 11) && y > 27 - noise(x / 4, 4) * 4 ? (night ? 0 : 0.334) : null), BLUE);
  f.wash((x, y) => (inside(x, y, 11.5) && (x === 32 || x === 39 || y === 17 || y === 26) ? 0 : null));
  f.wash((x, y) => (Math.abs(x + 0.5 - 36) < 10 + (y - 35) * 0.9 ? ((x + ((y / 3) | 0) * 5) % 10 === 0 || y % 3 === 0 ? (night ? 0 : 0.667) : night ? 0.334 : 1) : null), BLACK, 21, 36, 51);
  // A ladder, waiting.
  f.line(46, 9, 52, 44, night ? 1 : 0.667);
  f.line(50, 9, 56, 44, night ? 1 : 0.667);
  for (let y = 13; y < 44; y += 5) f.line(47 + (y - 9) / 6, y, 50 + (y - 9) / 6, y, night ? 1 : 0.667);
};

const compass: Paint = (f, night) => {
  const [cx, cy] = [36, 24];
  // Chart paper, with rhumb lines and soundings.
  f.wash(() => (night ? 0 : 1));
  f.wash((x, y) => {
    const a = (Math.atan2(y + 0.5 - cy, x + 0.5 - cx) / Math.PI) * 8;
    return Math.abs(a - Math.round(a)) * Math.hypot(x - cx, y - cy) < 1.1 ? (night ? 0.334 : 0.667) : null;
  }, BLUE);
  f.wash((x, y) => (y > 40 - noise(x / 7, 5) * 10 - Math.max(0, x - 50) * 0.7 ? (night ? 0.2 : 0.8) : null), BLUE);
  const ring = (r: number, light: number, ink: 0 | 1 = BLACK) => f.wash((x, y) => (Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r) < 0.55 ? light : null), ink);
  f.disc(cx, cy, 20, night ? 0 : 1);
  ring(20, night ? 1 : 0);
  ring(17.5, night ? 0.667 : 0.334, BLUE);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    f.line(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, cx + Math.cos(a) * 19.4, cy + Math.sin(a) * 19.4, night ? 1 : 0);
  }
  const star = (turn: number, long: number, wide: number, a: number, b: number, ink: 0 | 1) =>
    f.wash((x, y) => {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
      const ang = (((Math.atan2(dy, dx) + turn) / (Math.PI / 2)) % 1 + 1) % 1;
      const off = Math.min(ang, 1 - ang) * (Math.PI / 2);
      const d = Math.hypot(dx, dy);
      const along = d * Math.cos(off);
      return d * Math.sin(off) < wide * (1 - along / long) && along < long ? (ang < 0.5 ? a : b) : null;
    }, ink);
  star(Math.PI / 4, 12, 4, night ? 0.334 : 0.667, night ? 0.667 : 0.334, BLUE);
  star(0, 18, 4.6, night ? 1 : 0, night ? 0.334 : 1, BLACK);
  star(0, 18, 0.9, night ? 1 : 0, night ? 1 : 0, BLACK);
  f.disc(cx, cy, 2, night ? 1 : 0);
  f.dot(cx, cy, night ? 0 : 1);
  f.dot(cx - 1, cy - 1, night ? 0 : 1);
};

const door: Paint = (f, night) => {
  // A dark hall, and one door open on the light.
  f.wash((x, y) => (y < 38 ? (x % 12 === 0 || y % 19 === 18 ? (night ? 0.2 : 0.334) : 0) : (x + ((y / 3) | 0) * 7) % 14 === 0 || y % 3 === 0 ? 0 : night ? 0.17 : 0.334));
  f.wash((x, y) => (x > 26 - (y - 38) * 1.7 && x < 45 - (y - 38) * 0.2 ? ((x + y * 2) % 13 === 0 ? 0.667 : 1) : null), BLACK, 0, 38);
  f.box(24, 5, 23, 33, night ? 0.667 : 1);
  f.box(26, 7, 19, 31, 0);
  f.wash((_x, y) => (night ? 0.42 + (y / 38) * 0.25 : 0.62 + (y / 38) * 0.3), BLUE, 27, 8, 44, 38);
  f.disc(36, night ? 16 : 24, night ? 3 : 5, 1);
  f.wash((x, y) => (y > 29 - noise(x / 4, 9) * 4 ? 0.334 : null), BLUE, 27, 20, 44, 38);
  f.wash((x, y) => (Math.abs(x + 0.5 - 35.5 - Math.sin(y / 3)) < (y - 27) * 0.45 ? 1 : null), BLACK, 27, 29, 44, 38);
  // The door leaf, swung inwards.
  f.wash((x, y) => (y > 7 - (x - 45) * 0.25 && y < 38 + (x - 45) * 0.45 ? (x === 45 || x === 57 ? 0 : 0.334) : null), BLUE, 45, 2, 58, 46);
  f.wash((x, y) => (y > 12 - (x - 45) * 0.2 && y < 20 ? 0.667 : y > 24 && y < 34 + (x - 45) * 0.4 ? 0.667 : null), BLUE, 48, 8, 55, 42);
  f.box(47, 22, 1, 2, 1);
  // Somebody on the threshold.
  f.disc(33, 20.5, 2, 0);
  f.wash((x, y) => (Math.abs(x + 0.5 - 33) < mix(2, 3.6, (y - 23) / 10) ? 0 : null), BLACK, 28, 23, 39, 33);
  f.box(31, 33, 2, 6, 0);
  f.box(34, 33, 2, 6, 0);
};

export const VIGNETTES: Record<string, Paint> = { crossroads, sea, pump, street, desk, library, compass, door };
