import { drift, ease, type Field, GOLD, hash, type Ink, LAND, mix, SKY } from './field.ts';

/**
 * The front page's picture. A road divides above a bay. One way goes down to a harbour village, the other climbs the
 * headland to a tower with its lamp lit. Somebody has stopped where they part. In Ink it is a clear moonlit night; in
 * Paper, the pale hour when the moon is still up and the sky has begun to warm.
 *
 * It is drawn for a grid of about 264 by 204 and never shrunk. A grid of another shape shows less or more of the edges:
 * more sky on a tall phone, more coast on a wide screen. Everything that matters keeps inside the middle 200 by 180.
 */
export const HERO = { w: 264, h: 204 };
/** The palest tone of each ink. The stylesheet's ramps have one more colour than this. */
export const TOP: Record<Ink, number> = { [LAND]: 5, [SKY]: 7, [GOLD]: 3 };

const HORIZON = 106;
const MOON = { x: 106, y: 46, r: 15 };
const TOWER = { x: 199, foot: 89 };
/** The top left corner of the traveller, and the flame in the lantern. */
const WHO = { x: 121, y: 154 };
const LAMP = { x: WHO.x - 2, y: WHO.y + 17 };

type Point = readonly [number, number];
/** A smooth line through a few points, as a height for each x. */
function profile(points: readonly Point[]) {
  return (x: number) => {
    const n = points.findIndex(([px]) => px >= x);
    const i = n < 1 ? (n < 0 ? points.length - 1 : 1) : n;
    const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
    return mix(y0, y1, ease(Math.min(1, Math.max(0, (x - x0) / (x1 - x0)))));
  };
}
const coast = profile([[-90, 117], [0, 120], [46, 126], [84, 131], [118, 137], [150, 140]]);
const headland = profile([[130, 141], [139, 133], [146, 113], [155, 100], [176, 93], [199, 89], [236, 85], [360, 72]]);
const knoll = profile([[134, 150], [160, 137], [190, 121], [226, 110], [268, 104], [360, 98]]);
const ground = profile([[-90, 134], [10, 138], [62, 145], [104, 151], [142, 153], [180, 143], [222, 130], [264, 123], [360, 112]]);
const bankLeft = profile([[-90, 158], [0, 167], [46, 179], [84, 198], [104, 226]]);
const bankRight = profile([[164, 226], [184, 199], [216, 182], [264, 169], [360, 152]]);

/** Which way the moon is from here. */
const side = (x: number) => (x < MOON.x ? 1 : -1);

export function paintHero(f: Field, night: boolean) {
  sky(f, night);
  mountains(f, night);
  water(f, 0, night);
  boat(f, night);

  // The low coast on the left, and the village at the end of the lower road.
  land(f, coast, night, { rim: 4, lit: 2.7, deep: 1.4, fall: 16, to: 156 });
  road(f, night, [[84, 150, 2.6], [90, 144, 2.2], [86, 139, 1.8], [77, 138, 1.4], [70, 135, 1]]);
  village(f, night);

  // The headland: a cliff over the bay, with turf on top.
  land(f, headland, night, { rim: 4, lit: 3, deep: 1.5, fall: 22, to: 154 });
  cliff(f, night);
  road(f, night, [[230, 113, 1.8], [226, 105, 1.4], [212, 101, 1.1], [205, 95, 0.9], [202, 89, 0.7]]);
  tower(f, night);
  land(f, knoll, night, { rim: 4, lit: 2.9, deep: 1.2, fall: 26, to: 156 });
  for (const [x, y, r] of [[158, 139, 3], [165, 135, 4], [252, 108, 5], [260, 106, 4], [274, 105, 6]] as const) tree(f, x, y, r);
  road(f, night, [[184, 145, 3.4], [194, 137, 2.8], [214, 130, 2.4], [228, 122, 2], [229, 111, 1.6]]);

  // The ground we stand on, where the road divides.
  land(f, ground, night, { rim: 4, lit: 2.8, deep: 1, fall: 44 });
  for (const [x, y, r] of [[30, 142, 5], [39, 144, 4], [16, 141, 6], [240, 129, 5], [249, 128, 7], [262, 126, 5]] as const) tree(f, x, y, r);
  road(f, night, [[78, 146, 3], [84, 150, 3.6], [98, 154, 4.6], [114, 159, 6.4], [128, 166, 9], [136, 176, 12]]);
  road(f, night, [[186, 142, 3.2], [176, 149, 4], [160, 156, 5], [146, 163, 7], [137, 171, 11], [136, 184, 19], [131, 204, 34], [127, 230, 50]]);

  signpost(f, night);
  oldTree(f, night);
  bank(f, bankLeft, 3);
  bank(f, bankRight, 8);
  f.stamp(TRAVELLER, WHO.x, WHO.y, night ? { '#': [0, LAND], d: [1, LAND], m: [4, LAND], h: [2, LAND], g: [2, GOLD], G: [1, GOLD] } : { '#': [0, LAND], d: [1, LAND], m: [3, LAND], h: [2, LAND], g: [1, GOLD], G: [0, GOLD] });
}

/* The far distance */

function sky(f: Field, night: boolean) {
  f.wash((x, y) => {
    const fall = Math.max(0, y) / HORIZON;
    const halo = Math.max(0, 1 - Math.hypot(x - MOON.x, (y - MOON.y) * 1.08) / 96);
    return night ? 2.4 * fall ** 1.5 + 2.6 * halo ** 1.9 : 0.7 + 4.5 * fall ** 1.15 + 1.1 * halo ** 1.8;
  }, SKY);
  if (night) {
    // The first hundred and thirty are over the bay. The rest are higher up, where only a tall frame shows them.
    for (let i = 0; i < 360; i++) {
      const [x, y] = [Math.floor(hash(i, 1) * 420) - 78, i < 130 ? Math.floor(hash(i, 2) ** 1.4 * 92) - 12 : -Math.floor(hash(i, 2) * 200) - 10];
      if (Math.hypot(x - MOON.x, y - MOON.y) > 34) f.dot(x, y, hash(i, 3) > 0.72 ? 5 : hash(i, 3) > 0.35 ? 4 : 3, SKY);
    }
    // A few bright ones, drawn as small crosses.
    for (const [x, y] of STARS) {
      f.box(x - 1, y, 3, 1, 3, SKY);
      f.box(x, y - 1, 1, 3, 3, SKY);
      f.dot(x, y, 7, SKY);
    }
  }
  // The moon, with its seas.
  f.wash((x, y) => {
    const [dx, dy] = [x + 0.5 - MOON.x, y + 0.5 - MOON.y];
    if (Math.hypot(dx, dy) > MOON.r) return null;
    const seas = [[-5, -5, 5], [2, -7, 3.4], [-7, 2, 3.6], [5, 0, 3], [0, 4, 2.2], [7, 6, 2]] as const;
    return seas.some(([sx, sy, r]) => Math.hypot(dx - sx, (dy - sy) * 1.15) < r + hash(x, y) * 0.5) ? 6 : 7;
  }, SKY, MOON.x - 16, MOON.y - 16, MOON.x + 16, MOON.y + 16);
  cloud(f, 62, 60, 58, 5, 11, night);
  cloud(f, 142, 67, 40, 4, 23, night);
  cloud(f, 232, 30, 46, 6, 37, night);
  cloud(f, 4, 32, 44, 5, 41, night);
  cloud(f, 262, 74, 40, 4, 59, night);
  cloud(f, 168, -34, 50, 5, 71, night);
  cloud(f, 70, -78, 44, 4, 83, night);
}
const STARS: readonly Point[] = [[52, 17], [157, 22], [178, 52], [226, 58], [24, 66], [143, 9], [251, 12], [182, -24], [84, -46], [222, -66], [138, -92], [58, -118], [196, -138]];

/** A long flat cloud. The moon lights the side that faces it. */
function cloud(f: Field, cx: number, base: number, half: number, tall: number, seed: number, night: boolean) {
  for (let x = Math.round(cx - half); x <= cx + half; x++) {
    const across = Math.abs(x - cx) / half;
    const body = (1 - across ** 2) ** 0.8;
    const up = Math.round(body * tall * (0.35 + drift(x / 7, seed) * 0.95));
    const down = Math.round(body * 2 * drift(x / 11, seed + 1));
    const near = Math.max(0, 1 - Math.abs(x - MOON.x) / 90);
    const lit = night ? 2.6 + near * 3 : 5 + near * 2;
    for (let y = -up; y <= down; y++) {
      const edge = y === -up || (base > MOON.y && y < -up + 2 && near > 0.55);
      f.dot(x, base + y, edge ? Math.round(lit) : night ? 1.6 + near * 1.6 + (y < 0 ? 0.3 : 0) : 3.6 + near * 0.6, SKY);
    }
  }
}

/** Two ranges beyond the bay, each peak with a lit face and a dark one, standing in mist. */
function mountains(f: Field, night: boolean) {
  const range = (peaks: readonly (readonly [number, number, number])[], lit: number, dark: number, mist: number, seed: number) => {
    f.wash((x, y) => {
      let best = 1e9;
      let owner = peaks[0]!;
      const rough = (drift(x / 3.5, seed) - 0.5) * 3.4;
      for (const peak of peaks) {
        const top = peak[1] + (Math.abs(x - peak[0]) / peak[2]) * (HORIZON - peak[1]) + rough;
        if (top < best) [best, owner] = [top, peak];
      }
      if (y < best) return null;
      const deep = y - owner[1];
      const spine = owner[0] + side(owner[0]) * -1 * deep * 0.18 + (drift(y / 3, seed + owner[0]) - 0.5) * 7;
      const facing = (x - spine) * side(owner[0]) > 0;
      const gully = drift((x + deep * 0.7 * side(owner[0])) / 4, seed + 9) > 0.66 ? 0.5 : 0;
      return mix(facing ? lit - gully : dark + gully * 0.5, mist, Math.max(0, (y - 84) / (HORIZON - 84)) ** 1.5);
    }, SKY, -Infinity, 60, Infinity, HORIZON);
  };
  if (night) {
    range([[18, 74, 62], [62, 84, 40], [150, 78, 48], [186, 86, 40], [240, 70, 66], [310, 76, 60], [-50, 78, 60]], 3.2, 2.2, 3.9, 5);
    range([[-20, 90, 50], [38, 93, 34], [84, 98, 26], [128, 97, 30], [168, 94, 32]], 2, 1.2, 2.6, 17);
  } else {
    range([[18, 74, 62], [62, 84, 40], [150, 78, 48], [186, 86, 40], [240, 70, 66], [310, 76, 60], [-50, 78, 60]], 3.9, 3, 4.9, 5);
    range([[-20, 90, 50], [38, 93, 34], [84, 98, 26], [128, 97, 30], [168, 94, 32]], 2.6, 1.9, 3.7, 17);
  }
}

/** The bay. The moon lies across it in level strokes, close together far out and longer near the shore. */
function water(f: Field, t: number, night: boolean, only?: Field) {
  f.wash((x, y) => {
    if (only && only.ink[only.cell(x, y)] !== SKY) return null;
    const row = y - HORIZON;
    if (row === 0) return night ? 4 : 7;
    const calm = night ? 2.5 - row * 0.05 : 4.7 - row * 0.07;
    const reach = 7 + row * 0.62;
    const off = Math.abs(x - MOON.x - Math.sin(row * 0.9) * 1.5) / reach;
    const size = 3 + Math.floor(row / 5);
    const wave = drift((x + row * 7.3) / size + t * 0.05, row * 31);
    if (off < 1 && wave > 0.24 + off * 0.62 + (row % 2) * 0.16) return off < 0.55 ? 7 : off < 0.8 ? 6 : 5;
    // Elsewhere, a few quiet ripples.
    const ripple = row > 3 && row % 3 === 0 && drift(x / (6 + row / 3) + t * 0.012, row * 17) > 0.78;
    return ripple ? Math.round(calm) + 1 : calm + Math.max(0, 1 - off / 2.4) * 0.9;
  }, SKY, only ? MOON.x - 44 : -Infinity, HORIZON, only ? MOON.x + 44 : Infinity, 142);
}

function boat(f: Field, night: boolean) {
  const key = { s: [night ? 5 : 3, LAND], d: [night ? 4 : 2, LAND], '#': [0, LAND], w: [night ? 0 : 3, LAND] } as const;
  f.stamp(['...#...', '..s#...', '..s#d..', '.ss#d..', '.ss#dd.', 'sss#dd.', '...#...', '#######', '.#####.', '..www..'], 132, 107, key);
}

/* Land */

interface Lie {
  rim: number;
  lit: number;
  deep: number;
  fall: number;
  /** Where nearer ground hides the rest. */
  to?: number;
}
/** A slope of turf. Its crest catches the moon, and it darkens as it falls away in broad soft folds. */
function land(f: Field, top: (x: number) => number, night: boolean, lie: Lie) {
  f.wash((x, y) => {
    const crest = Math.round(top(x));
    if (y < crest) return null;
    const deep = y - crest;
    if (deep === 0) return lie.rim - (hash(x, crest) > 0.8 ? 1 : 0);
    const fold = drift((x + deep * 1.7) / 26, 3) + drift((x - deep * 2.3) / 17, 4) - 1;
    const toMoon = Math.max(0, 1 - Math.abs(x - MOON.x) / 190);
    // Tufts of longer grass, set out in short marks and never as speckle.
    const tuft = deep > 3 && hash(x >> 1, y) > 0.986 ? 1 : 0;
    return mix(lie.lit, lie.deep, (deep / lie.fall) ** 0.75) + fold * 0.55 + toMoon * 0.35 + tuft + (night ? 0 : 0.15);
  }, LAND, -Infinity, 70, Infinity, lie.to);
}

/** The face of the headland, cut into ledges. */
function cliff(f: Field, night: boolean) {
  f.wash((x, y) => {
    const crest = headland(x);
    const turf = 2 + drift(x / 4, 8) * 3;
    const foot = 131 + drift(x / 4, 31) * 3 - Math.max(0, x - 146) * 0.1;
    if (y < crest + turf || y > foot || x > 178 - (y - 96) * 0.1 + drift(y / 4, 3) * 9) return null;
    // Buttresses, each with a lit side, a dark side and a crack between it and the next.
    const across = (x + (y - crest) * 0.3) / 7 + drift(y / 8, 13) * 0.9;
    const part = across - Math.floor(across);
    const away = (x - 140) / 42;
    const height = hash(Math.floor(across), 21) * 0.8;
    const step = drift(y / 5 + Math.floor(across) * 3.7, 29) > 0.8 ? 0.7 : 0;
    const tone = part > 0.86 ? 0.6 : part < 0.42 ? 4.3 - away * 2 - height + step : 2.7 - away * 1.6 - height * 0.5;
    return Math.max(night ? 0 : 1, Math.round(tone));
  }, LAND, 134, 96, 192, 142);
  // Surf where it meets the bay.
  for (let x = 118; x < 139; x++) if (drift(x / 3, 77) > 0.42) f.dot(x, 138 - Math.max(0, x - 134) * 0.5, 5);
}

/** A road through a list of places, each with half its width. It is lit along one edge and worn in the middle. */
function road(f: Field, night: boolean, way: readonly (readonly [number, number, number])[]) {
  const mask = new Map<number, number>();
  const at = (k: number, i: number) => way[Math.min(way.length - 1, Math.max(0, i))]![k]!;
  for (let i = 0; i < way.length - 1; i++) {
    for (let s = 0; s <= 60; s++) {
      const t = s / 60;
      const [x, y, r] = [0, 1, 2].map((k) => {
        const [a, b, c, d] = [at(k, i - 1), at(k, i), at(k, i + 1), at(k, i + 2)];
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      }) as [number, number, number];
      const tall = Math.max(0.5, r * 0.3);
      for (let dy = -Math.ceil(tall); dy <= tall; dy++) {
        const wide = r * Math.sqrt(Math.max(0, 1 - (dy / (tall + 0.5)) ** 2));
        for (let px = Math.round(x - wide); px <= Math.round(x + wide); px++) mask.set((Math.round(y) + dy) * 4096 + px + 1000, r);
      }
    }
  }
  for (const [spot, r] of mask) {
    const [x, y] = [(spot % 4096) - 1000, Math.floor(spot / 4096)];
    const left = !mask.has(spot - 1);
    const right = !mask.has(spot + 1);
    let tone = night ? 4.2 : 4.6;
    if (r > 3) {
      // Closer to, there are ruts, stones and a shaded verge.
      const shade = (y - 160) / 60;
      tone -= Math.max(0, shade) * (night ? 1.3 : 1);
      tone += (drift(x / (r * 0.5), 60) - 0.5) * 0.7;
      const stone = hash(x >> 1, y);
      if (stone > 0.982) tone = Math.round(tone) + 1;
      else if (stone < 0.02) tone = Math.round(tone) - 1;
      if (left) tone = 5;
      if (right || !mask.has(spot + 4096)) tone = 1.5;
    }
    f.dot(x, y, tone);
  }
}

/** A round hedgerow tree, lit from the moon's side. */
function tree(f: Field, x: number, y: number, r: number) {
  f.box(x, y - 1, 1, 3, 0);
  f.wash((px, py) => {
    const [dx, dy] = [px - x, (py - (y - r)) * 1.1];
    const d = Math.hypot(dx, dy) + (hash(px, py) - 0.5) * 1.6;
    if (d > r) return null;
    const lit = (dx * side(x) * 0.8 - dy) / r + (hash(px >> 1, py) - 0.5) * 0.5;
    return (lit > 0.7 ? 3 : lit > 0.15 ? 2 : lit > -0.4 ? 1 : 0);
  }, LAND, x - r - 1, y - 2 * r - 2, x + r + 2, y + 1);
}

/* What people have built */

/** Houses above a small quay. A few people are still up. */
function village(f: Field, night: boolean) {
  const [wall, shade, roof, ridge] = night ? [3, 1, 0, 3] : [4, 2, 1, 3];
  const house = (x: number, y: number, w: number, h: number, windows: readonly number[], chimney = false) => {
    const rise = Math.ceil(w / 4);
    f.box(x, y - h, w, h, shade);
    f.box(x + w - 2, y - h, 2, h, wall);
    for (let i = 0; i <= rise; i++) f.box(x - 1 + i, y - h - i, w + 2 - i * 2, 1, i === rise ? ridge : roof);
    if (chimney) f.box(x + 1, y - h - rise - 2, 2, 3, roof);
    for (const i of windows) {
      f.box(x + i, y - h + 2, 1, 2, 3, GOLD);
      f.dot(x + i, y - h + 4, 1, GOLD);
    }
  };
  house(42, 131, 9, 6, [2]);
  house(52, 129, 7, 7, [2], true);
  // A small church.
  f.box(61, 119, 4, 13, shade);
  f.box(64, 119, 1, 13, wall);
  f.stamp(['..#..', '..#..', '.###.', '.###.', '#####'], 60, 114, { '#': [roof, LAND] });
  f.box(62, 123, 1, 2, 2, GOLD);
  house(66, 133, 10, 6, [2, 6]);
  house(78, 136, 8, 5, [4], true);
  house(35, 133, 7, 5, []);
}

function tower(f: Field, night: boolean) {
  const { x, foot } = TOWER;
  const stone = night ? [3, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 0] : [4, 5, 5, 5, 4, 4, 3, 3, 2, 2, 2, 1, 1];
  const shaft = (y0: number, y1: number, half: (y: number) => number, dim = 0) => {
    for (let y = y0; y <= y1; y++) {
      const w = half(y);
      for (let i = -w; i <= w; i++) {
        const tone = stone[Math.round(((i + w) / (2 * w)) * (stone.length - 1))]!;
        // Courses of stone, picked out here and there.
        const joint = (y % 4 === 0 && hash(i >> 1, y) > 0.45) || (y % 4 !== 0 && hash(i + ((y >> 2) & 1) * 2, y >> 2) > 0.9);
        f.dot(x + i, y, Math.max(0, tone - (joint ? 1 : 0) - dim));
      }
    }
  };
  shaft(48, foot + 1, (y) => (y > foot - 3 ? 8 : y > 72 ? 7 : 6));
  // The gallery on its corbels, and the lamp room above.
  shaft(45, 47, (y) => 9 - (y - 45));
  f.box(x - 9, 48, 19, 1, 0);
  for (let i = -8; i <= 8; i += 4) f.dot(x + i, 49, 0);
  f.box(x - 9, 41, 19, 1, night ? 4 : 3);
  for (let i = -9; i <= 9; i += 3) f.box(x + i, 42, 1, 3, night ? 1 : 2);
  f.box(x - 4, 34, 9, 11, 0);
  for (const i of [-3, -1, 1, 3]) f.box(x + i, 36, 1, 7, 3, GOLD);
  f.box(x - 2, 36, 1, 7, 2, GOLD);
  f.box(x, 36, 1, 7, 3, GOLD);
  f.box(x + 2, 36, 1, 7, 2, GOLD);
  // A lead roof.
  for (let i = 0; i <= 6; i++) {
    const w = Math.round(5.6 * (1 - i / 7) ** 0.8);
    f.box(x - w, 33 - i, w * 2 + 1, 1, night ? 1 : 2);
    f.box(x - w, 33 - i, Math.max(1, Math.round(w * 0.6)), 1, 4);
  }
  f.box(x, 24, 1, 3, night ? 3 : 1);
  // Narrow windows and the door.
  f.box(x + 1, 56, 1, 4, 0);
  f.box(x + 1, 69, 1, 4, 0);
  f.stamp(['.##.', '####', '####', '####', '####', '####'], x + 1, foot - 5, { '#': [0, LAND] });
  // The keeper's cottage and a length of wall.
  const [wall, dark] = night ? [3, 0] : [4, 1];
  f.box(x + 12, foot - 6, 14, 6, wall - 1);
  f.box(x + 12, foot - 6, 4, 6, wall + 1);
  for (let i = 0; i < 5; i++) f.box(x + 11 + i, foot - 7 - i, 16 - i * 2, 1, i === 4 ? wall : dark);
  f.box(x + 21, foot - 11, 2, 4, dark);
  f.box(x + 19, foot - 4, 2, 2, 3, GOLD);
}

function signpost(f: Field, night: boolean) {
  const [x, top, foot] = [152, 126, 164];
  f.box(x, top, 3, foot - top, 0);
  f.box(x, top, 1, foot - top, night ? 3 : 2);
  f.box(x - 1, foot - 2, 5, 2, 0);
  f.dot(x + 1, top - 1, night ? 3 : 1);
  const arm = (y: number, dir: 1 | -1, long: number) => {
    for (let i = 0; i < long; i++) {
      const nip = Math.max(0, i - (long - 4));
      for (let j = nip; j < 7 - nip; j++) {
        // A pale board with a dark edge, and a few marks where the names would be.
        const edge = j === 6 - nip || (nip > 0 && j === nip && dir > 0);
        const word = j === 3 && i > 3 && i < long - 5 && hash(i, y) > 0.3;
        f.dot(x + (dir > 0 ? 3 + i : -1 - i), y + j, edge ? 0 : word ? 1 : j === nip ? 5 : night ? 3 : 4);
      }
    }
  };
  arm(129, -1, 19);
  arm(139, 1, 19);
}

/* Close to */

/** A dark bank of long grass at our feet. */
function bank(f: Field, top: (x: number) => number, seed: number) {
  f.wash((x, y) => (y >= top(x) ? mix(1, 0, (y - top(x)) / 9) : null));
  for (let x = f.left; x < f.left + f.w; x++) {
    if (hash(x, seed) < 0.45) continue;
    const root = top(x);
    const tall = 3 + hash(x, seed + 1) ** 2 * 11;
    const lean = (hash(x, seed + 2) - 0.35) * 5;
    for (let i = 0; i <= tall; i++) {
      const t = i / tall;
      const tip = i > tall - 2 && hash(x, seed + 3) > 0.55;
      f.dot(x + lean * t * t, root + 2 - i, tip ? 3 : t > 0.6 ? 1 : 0);
    }
  }
}

/** An old tree on the left, leaning away from the sea wind. It frames the scene and stays out of its way. */
function oldTree(f: Field, night: boolean) {
  const limb = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, bend: number) => {
    const steps = Math.abs(y1 - y0) * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [x, y, w] = [mix(x0, x1, t) + Math.sin(t * Math.PI) * bend, mix(y0, y1, t), mix(w0, w1, t)];
      f.box(Math.round(x - w / 2), Math.round(y), Math.max(1, Math.round(w)), 1, 0);
      if (w > 2.5) f.dot(Math.round(x - w / 2) + Math.round(w) - 1, Math.round(y), hash(Math.round(y), x0) > 0.35 ? (night ? 3 : 2) : 1);
    }
  };
  limb(4, 190, 12, 96, 13, 8, -3);
  limb(12, 98, 2, 40, 7, 3, 4);
  limb(12, 100, 34, 58, 6, 2, 3);
  limb(26, 74, 50, 52, 3, 1, -2);
  limb(5, 70, -22, 38, 4, 2, 0);
  const leaves: readonly (readonly [number, number, number])[] = [[-26, 34, 20], [-6, 20, 21], [14, 8, 20], [2, 40, 17], [22, 28, 17], [36, 14, 13], [38, 42, 12], [50, 50, 8], [30, 56, 8], [-20, 56, 14], [50, 28, 7]];
  f.wash((x, y) => {
    let tone: number | null = null;
    const rough = (drift(x / 2.3, y >> 1) - 0.5) * 5;
    const leaf = drift(x / 1.6, y * 3) > 0.52;
    for (const [cx, cy, r] of leaves) {
      const [dx, dy] = [x - cx, (y - cy) * 1.25];
      const d = Math.hypot(dx, dy) + rough;
      if (d > r) continue;
      // Each clump is lit on the side towards the moon.
      const lit = (dx * 0.9 - dy * 0.5) / r;
      tone = lit > 0.62 && leaf ? 3 : lit > 0.25 && leaf ? 1 : tone ?? 0;
    }
    return tone;
  }, LAND, -60, -20, 64, 76);
}

/** The traveller, seen from behind, looking up at the sign with a lantern held out. */
const TRAVELLER = [
  '......####......',
  '.....#dd##m.....',
  '.....#ddd#m.....',
  '....ddd####mm...',
  '...#########h...',
  '.....gd###m.....',
  '.....gd##hm.....',
  '....gdd##hhm....',
  '...gddd###hm....',
  '...gddd###hhm...',
  '...gdd#dd##hm...',
  '...gddd#d##hhm..',
  '....gdd##dd#hm..',
  '....gdd###d#hm..',
  '....gdd###d#hm..',
  '....gdd##dd#hm..',
  '....gddddd##hm..',
  '....gdd#d###hm..',
  '...gddd#d##dhm..',
  '...gdd##d##dhhm.',
  '...gdd##d###dhm.',
  '...gdd#dd###dhm.',
  '..gddd#d####dhm.',
  '..gdd##d####dhm.',
  '...g##.####.hm..',
  '.....##..##.....',
  '.....##..##.....',
  '.....##..##.....',
  '....g##..##.....',
  '....###..###....',
];

/** What moves: the lantern breathes, the moon's path shimmers, a star or two flickers and sparks drift up. */
export function stirHero(f: Field, still: Field, t: number, night: boolean) {
  water(f, t, night, still);
  if (night) {
    STARS.forEach(([x, y], i) => {
      if (Math.sin(t / 9 + i * 2.1) > 0.55 && still.ink[still.cell(x, y)] === SKY) {
        f.box(x - 1, y, 3, 1, 2, SKY);
        f.box(x, y - 1, 1, 3, 2, SKY);
        f.dot(x, y, 5, SKY);
      }
    });
  }
  const breath = 0.5 + 0.5 * Math.sin(t / 8);
  // Light in the air, and then on the road.
  f.lamp(TOWER.x, 39, 17, 15, (night ? 0.72 : 0.5) + breath * 0.06, TOP);
  f.lamp(LAMP.x, LAMP.y, 17, 15, (night ? 0.8 : 0.6) + breath * 0.08, TOP);
  f.lamp(LAMP.x + 4, LAMP.y + 13, night ? 50 : 32, night ? 18 : 11, (night ? 0.66 : 0.6) + breath * 0.07, TOP);
  // The traveller stands in front of it.
  TRAVELLER.forEach((row, j) => [...row].forEach((c, i) => {
    const from = still.cell(WHO.x + i, WHO.y + j);
    if (c !== '.' && from >= 0) f.dot(WHO.x + i, WHO.y + j, still.tone[from]!, still.ink[from] as Ink);
  }));
  // An arm, and the lantern hanging from it.
  f.line(WHO.x + 5, WHO.y + 8, WHO.x - 2, WHO.y + 11, 0);
  f.line(WHO.x + 5, WHO.y + 9, WHO.x - 1, WHO.y + 12, 1);
  f.line(WHO.x + 4, WHO.y + 11, WHO.x + 1, WHO.y + 12, 1, GOLD);
  f.stamp(['..#..', '.#.#.', '#####', '#wWw#', '#wWw#', '#wWw#', '#####'], LAMP.x - 2, LAMP.y - 4, { '#': [0, LAND], w: [2, GOLD], W: [breath > 0.25 ? 3 : 2.6, GOLD] });
  for (let i = 0; i < 3; i++) {
    const life = (t * 0.3 + i * 47) % 140;
    if (life < 40) f.dot(LAMP.x + Math.round(Math.sin(life / 7 + i) * 4) - i * 3, LAMP.y - 9 - life, life > 30 ? 1 : 2, GOLD);
  }
}
