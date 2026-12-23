import { STAMP_LABEL } from './labels';
import type { Stamp } from './schema';

/** Small text helpers. All human-facing formatting is en-GB. */

export function countWords(...parts: (string | undefined)[]): number {
  const text = parts
    .join(' ')
    .replace(/\[\^\d+\]/g, '')
    .replace(/\]\([^)]*\)/g, ' ')
    .replace(/[*_>#`[\]]/g, ' ');
  return text.match(/[\p{L}\p{N}£][\p{L}\p{N}’'.,:/-]*/gu)?.length ?? 0;
}

export function slugify(s: string): string {
  return (
    s
      .normalize('NFKD')
      .replace(/[\u0300-\u036f’']/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/, '') || 'untitled'
  );
}

const LONDON = 'Europe/London';
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: LONDON });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: LONDON });
/** 22 December 2026 */
export const formatDate = (ms: number) => longDate.format(ms);
/** Tuesday 22 December 2026 */
export const formatDay = (ms: number) => `${weekday.format(ms)} ${longDate.format(ms)}`;

/** A choice or step number as it is printed: 01, 02, 03. */
export const numbered = (n: number) => String(n).padStart(2, '0');

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** Whole percentages that always add up to 100 (largest remainder). */
export function percentages(counts: readonly number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map((c) => (c / total) * 100);
  const floor = exact.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).toSorted((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    floor[i]!++;
  }
  return floor;
}

/** First sentences of a Markdown body as plain text. */
export function excerpt(md: string, max = 180): string {
  const plain = stripMarkdown(md).replace(/\s+/g, ' ').trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[,;:.\s]+$/, '')}…`;
}

export const stripMarkdown = (md: string) =>
  md
    .replace(/\[\^\d+\]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|`)/g, '')
    .replace(/^\s*(>|[-*]|\d+\.)\s+/gm, '');

/** A stamp in words. Sample testimony supplied at launch is never shown as though somebody had lived it. */
export const stampText = (x: { stamp: Stamp; isSeed: boolean }) =>
  `${STAMP_LABEL[x.stamp]}${x.isSeed && x.stamp === 'LIVED REPORT' ? ' (illustrative)' : ''}`;
