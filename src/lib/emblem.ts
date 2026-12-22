/** The mark: two leaves from one stem, on a 16 by 16 grid. 'a' is printed in the accent, '#' in ink. */
const GRID = [
  '................',
  '..aaaa..........',
  '.aaaaaaa...####.',
  '.aaaa.aaa.#####.',
  '.aaa.aaaa###.##.',
  '..aaa.aaa##.###.',
  '..aaaa.aa#.####.',
  '...aaaa.a.#####.',
  '.....aaa.#####..',
  '.......a.##.....',
  '.......##.......',
  '.......##.......',
  '.......##.......',
  '......###.......',
  '......####......',
  '................',
];

/** One path for each ink, drawn as runs of whole pixels. */
export const emblemPath = (mark: 'a' | '#'): string =>
  GRID.flatMap((row, y) => [...row.matchAll(mark === 'a' ? /a+/g : /#+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`)).join('');
