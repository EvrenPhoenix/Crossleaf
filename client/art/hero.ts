import { ease, type Field, GOLD, hash, LAND, mix, SKY } from './field.ts';

/**
 * The front page's picture. A road divides in a quiet valley: one way goes down to the sea, the other climbs to a
 * watchtower. Somebody has stopped where they part, and their lantern is the only warm light. In Ink it is a moonlit
 * night; in Paper, the pale hour before sunrise.
 *
 * The scene is drawn on a plan of 264 by 198 and fitted to whatever grid it is given, so a phone gets a smaller
 * drawing with pixels of the same size, never a shrunken one.
 */
export const HERO = { w: 264, h: 198 };

const HORIZON = 112;
const MOON = { x: 86, y: 47, r: 14 };
const TOWER = { x: 199, foot: 90, top: 43 };
const FORK = { x: 131, y: 151 };
const LAMP = { x: 113, y: 146 };

/** A smooth line through a few points. */
function curve(points: readonly (readonly [number, number])[]) {
  return (x: number) => {
    const i = Math.max(1, points.findIndex(([px]) => px >= x));
    const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
    return mix(y0, y1, ease(Math.min(1, Math.max(0, (x - x0) / (x1 - x0)))));
  };
}
const far = curve([[-20, 104], [24, 92], [58, 105], [112, 109], [150, 100], [190, 108], [290, 104]]);
const valley = curve([[-20, 117], [28, 122], [92, 131], [138, 121], [176, 96], [204, 89], [232, 91], [290, 103]]);
const near = curve([[-20, 156], [50, 168], [120, 179], [200, 172], [290, 150]]);
/** The middle of each road, from the fork (0) to its end (1). */
const toSea = (t: number) => [FORK.x - 10 * t - 52 * ease(t), mix(FORK.y, 129, t ** 0.72)] as const;
const toTower = (t: number) => [FORK.x + 12 * t + 50 * ease(t) + Math.sin(t * Math.PI * 2) * 9, mix(FORK.y, 92, t ** 0.86)] as const;

/** Turns places on the plan into places on the grid, and back. */
function plan(f: Field) {
  const s = f.w / HERO.w;
  const v = f.h / HERO.h;
  return { s, x: (n: number) => Math.round((n - 132) * s + f.w / 2), y: (n: number) => Math.round(n * v), ux: (n: number) => (n + 0.5 - f.w / 2) / s + 132, uy: (n: number) => (n + 0.5) / v, long: (n: number) => Math.max(1, Math.round(n * s)) };
}

export function paintHero(f: Field, night: boolean) {
  const p = plan(f);
  const moon = { x: p.x(MOON.x), y: p.y(MOON.y), r: MOON.r * p.s };

  // The sky. One even gradient down to the horizon and one halo, and nothing else for the eye to trip on.
  f.wash((x, y) => {
    const [ux, uy] = [p.ux(x), p.uy(y)];
    const fall = uy / HORIZON;
    const halo = Math.max(0, 1 - Math.hypot(ux - MOON.x, uy - MOON.y) / 74) ** 2.2;
    return night ? 0.13 + 0.3 * fall ** 2.2 + 0.34 * halo : 0.4 + 0.42 * fall ** 1.3 + 0.2 * halo;
  }, SKY);
  if (night) {
    for (const [x, y, bright] of [[18, 20, 1], [43, 58, 0], [52, 14, 0], [128, 18, 1], [139, 60, 0], [158, 33, 1], [176, 14, 0], [181, 66, 0], [222, 24, 1], [236, 57, 0], [250, 13, 0], [247, 78, 0], [112, 76, 0], [16, 78, 0]] as const) {
      f.dot(p.x(x), p.y(y), bright ? 1 : 0.76, SKY);
    }
  }
  f.disc(moon.x, moon.y, moon.r, 1, SKY);
  // Two long clouds, as flat as cut paper. One crosses the foot of the moon.
  const cloud = (x0: number, x1: number, y: number, tone: number) => {
    for (let row = 0; row < 3; row++) {
      const inset = [16, 0, 26][row]!;
      f.box(p.x(x0 + inset), p.y(y) + row, p.x(x1 - inset * 0.7) - p.x(x0 + inset), 1, tone, SKY);
    }
  };
  cloud(28, 122, 54, night ? 0.5 : 0.75);
  cloud(136, 214, 80, night ? 0.25 : 0.75);

  // Hills beyond the water, in one flat tone, and the sea in front of them.
  f.wash((x, y) => (p.uy(y) > far(p.ux(x)) ? (night ? 0.25 : 0.5) : null), SKY, 0, p.y(84), f.w, p.y(HORIZON));
  f.wash((x, y) => sea(p.ux(x), p.uy(y), x, y, 0, night), SKY, 0, p.y(HORIZON), f.w, p.y(136));

  // The valley floor, rising on the right to the headland. Moonlight catches its edge and nothing more.
  f.wash((x, y) => {
    const [ux, uy] = [p.ux(x), p.uy(y)];
    const top = valley(ux);
    if (uy < top) return null;
    if (uy - top < 1 / p.s) return night ? 0.667 : 0;
    return 0.334;
  }, LAND, 0, p.y(84));

  // The roads. They are widest at the reader's feet and thin to a single cell where they end.
  const road = (y: number) => (night ? mix(0.667, 0.4, (y - 160) / 34) : mix(1, 0.74, (y - 158) / 40));
  const lay = (cx: number, cy: number, half: number) => {
    const [x0, x1] = [p.x(cx - half), Math.max(p.x(cx + half), p.x(cx - half) + 1)];
    for (let x = x0; x < x1; x++) f.dot(x, p.y(cy), night && x === x0 && half > 2 && cy < 168 ? 1 : road(cy));
  };
  for (const [path, thin] of [[toSea, 1.2], [toTower, 0.9]] as const) {
    for (let i = 0; i <= 400; i++) {
      const t = i / 400;
      const [x, y] = path(t);
      lay(x, y, mix(7.5, thin, t ** 0.55));
    }
  }
  for (let y = FORK.y; y < HERO.h; y += 0.5) {
    const t = (y - FORK.y) / (HERO.h - FORK.y);
    lay(FORK.x + 1 + Math.sin(t * 2.6) * 7, y, mix(9, 30, t ** 1.25));
  }

  // The watchtower: a slender, tapering shaft with one lit side.
  const foot = p.y(TOWER.foot + 1);
  const head = p.y(TOWER.top);
  const tx = p.x(TOWER.x);
  const half = Math.max(2, Math.round(5.4 * p.s));
  for (let y = head; y <= foot; y++) {
    const w = half + (y > foot - 3 * p.s ? 1 : 0);
    for (let x = tx - w; x < tx + w; x++) {
      const across = (x - tx + w) / (2 * w);
      f.dot(x, y, night ? (across < 0.3 ? 1 : across < 0.5 ? 0.667 : 0.334) : across < 0.4 ? 1 : across < 0.65 ? 0.667 : 0.334);
    }
  }
  const lip = half + p.long(2);
  f.box(tx - lip, head - 1, lip * 2, p.long(3), night ? 0.334 : 0.1);
  f.box(tx - lip, head - 1, lip * 2, 1, night ? 0.667 : 0.334);
  // Battlements, then three small windows.
  for (let i = 0; i < 4; i++) f.box(tx - lip + Math.round((i * (lip * 2 - p.long(3))) / 3), head - 1 - p.long(3), p.long(3), p.long(3), night ? (i < 1 ? 1 : 0.334) : 0.05);
  for (const y of [54, 67]) f.box(tx, p.y(y), Math.max(1, p.long(1.6)), p.long(4), 0);
  f.box(tx - 1, foot - p.long(7), p.long(4), p.long(7), 0);

  // A bank in shadow, so that we stand somewhere.
  f.wash((x, y) => {
    const [ux, uy] = [p.ux(x), p.uy(y)];
    const edge = near(ux);
    const width = 21 + (uy - 172) * 0.55;
    if (uy < edge || Math.abs(ux - FORK.x - 6) < width) return null;
    return uy - edge < 1 / p.s ? (night ? 0.334 : 0.2) : 0;
  });

  // A fingerpost with two plain arms.
  const post = p.x(147);
  const base = p.y(153);
  f.box(post, p.y(122), p.long(2), base - p.y(122), 0);
  if (night) f.box(post, p.y(122), 1, base - p.y(122), 0.334);
  const arm = (y: number, dir: -1 | 1, size: number) => {
    const long = p.long(size);
    const deep = p.long(4.4);
    for (let i = 0; i < long; i++) {
      const nip = Math.max(0, i - (long - Math.ceil(deep / 2)));
      for (let j = nip; j < deep - nip; j++) f.dot(post + (dir < 0 ? 0 : p.long(2) - 1) + dir * i, p.y(y) + j, j === nip ? (night ? 1 : 0.334) : 0);
    }
  };
  arm(125, -1, 17);
  arm(132, 1, 17);

  // Somebody deciding, with their back to us and a lantern held out towards the left-hand road.
  const who = p.s > 0.8 ? FIGURE : SMALL_FIGURE;
  const left = p.x(123) - (who[0]!.length >> 1);
  const crown = p.y(163) - who.length;
  who.forEach((row, y) => [...row].forEach((c, x) => c !== '.' && f.dot(left + x, crown + y, c === 'o' ? (night ? 0.667 : 0.334) : 0)));
  f.line(p.x(LAMP.x), p.y(LAMP.y) - p.long(5), left + 2, crown + Math.round(who.length * 0.36), 0);
}

/** Drawn cell by cell. An o is an edge that the moon catches. */
const FIGURE = [
  '....###.....',
  '...#####....',
  '...o####....',
  '.o########..',
  '....###.....',
  '....###.....',
  '...o####....',
  '..o######...',
  '.o########..',
  '.o########..',
  '.o########..',
  '.o########..',
  '.o########..',
  '.o########..',
  '..o#######..',
  '..o#######..',
  '..o#######..',
  '..o#######..',
  '.o########..',
  '.o########..',
  '.o#########.',
  '.o#########.',
  'o##########.',
  'o##########.',
  '...##..##...',
  '...##..##...',
  '...##..##...',
  '..###..###..',
];
const SMALL_FIGURE = [
  '...##...',
  '..o###..',
  '.######.',
  '...##...',
  '..o###..',
  '.o#####.',
  '.o#####.',
  '.o#####.',
  '.o#####.',
  '..o####.',
  '..o####.',
  '.o#####.',
  '.o#####.',
  '.o######',
  'o#######',
  '..#..#..',
  '..#..#..',
  '..##.##.',
];

/** The surface of the sea, darker towards the shore, with the moon laid across it in short level strokes. */
function sea(ux: number, uy: number, x: number, y: number, t: number, night: boolean) {
  const row = uy - HORIZON;
  const still = night ? 0.27 - row * 0.004 : 0.72 - row * 0.008;
  const away = Math.abs(ux - MOON.x) / (6 + row * 1.25);
  if (away > 1) return still;
  const stroke = hash(Math.floor((x + ((t / 6 + y * 1.7) | 0)) / (3 + (y % 3))), y * 13);
  return stroke > 0.3 + away * 0.6 ? (night ? 1 : 1) : still + (1 - away) * 0.22;
}

/** What moves: the lantern breathes, the moon's path shimmers and, now and then, a mote of light drifts up. */
export function stirHero(f: Field, still: Field, t: number, night: boolean) {
  const p = plan(f);
  for (let y = p.y(HORIZON); y < p.y(134); y++) {
    for (let x = p.x(48); x < p.x(126); x++) {
      if (still.ink[y * f.w + x] === SKY) f.dot(x, y, sea(p.ux(x), p.uy(y), x, y, t, night), SKY);
    }
  }
  const breath = 0.5 + 0.5 * Math.sin(t / 7);
  const [lx, ly] = [p.x(LAMP.x), p.y(LAMP.y)];
  f.lamp(lx, ly, (night ? 36 : 25) * p.s, (night ? 1.15 : 0.92) + breath * 0.14);
  // The figure, the post and the bank stand in front of the light, so they keep their own colour.
  for (let i = 0; i < still.light.length; i++) {
    if (still.ink[i] === LAND && still.light[i]! < 0.06) {
      f.light[i] = 0;
      f.ink[i] = LAND;
    }
  }
  const w = p.s > 0.8 ? 2 : 1;
  const top = ly - p.long(4);
  f.dot(lx, top - 1, 0);
  f.box(lx - w, top, w * 2 + 1, 1, 0);
  f.box(lx - w, top + 1, w * 2 + 1, p.long(5), 0.7, GOLD);
  f.box(lx - w + 1, top + 1, w * 2 - 1, p.long(5), breath > 0.3 ? 1 : 0.85, GOLD);
  f.box(lx - w, top + 1 + p.long(5), w * 2 + 1, 1, 0);
  for (let i = 0; i < 3; i++) {
    const life = (t * 0.32 + i * 47) % 140;
    if (life > 44) continue;
    f.dot(lx + Math.round(Math.sin(life / 8 + i) * 3 * p.s) - i * 2, ly - 6 - life * p.s, life > 34 ? 0.5 : 0.75, GOLD);
  }
}
