import type { Lean } from './labels';

/**
 * The Instinct Profile. It is arithmetic, not judgement: every choice carries at most one mark on each axis, the marks
 * are counted, and the page shows the count.
 */

/** Below this many real readers a percentage would mislead, so the site gives plain counts and claims nothing. */
export const ENOUGH = 20;

/** What a reader can say drove a choice. */
export const REASONS = { risk: 'Too risky', rules: 'Followed the rules', proof: 'Needed more proof', gut: 'Gut instinct' } as const;
export type Reason = keyof typeof REASONS;
export const REASON_KEYS = Object.keys(REASONS) as [Reason, ...Reason[]];
const REASON_LEAN: Record<Reason, Lean> = { risk: 'cautious', proof: 'cautious', rules: 'rules', gut: 'improvise' };

const AXES = [
  { left: 'Cautious', right: 'Bold' },
  { left: 'Rules', right: 'Improvisation' },
  { left: 'Majority', right: 'Contrarian' },
] as const;
const AXIS: Record<Lean, readonly [axis: 0 | 1, side: 0 | 1]> = { cautious: [0, 0], bold: [0, 1], rules: [1, 0], improvise: [1, 1] };

/** One first choice, and how many real readers stood where at that step. */
export interface Mark {
  leans: Lean[];
  reason: string | null;
  same: number;
  most: number;
  total: number;
}
export interface Axis {
  left: string;
  right: string;
  counts: [number, number];
}
export function profile(marks: Mark[]): Axis[] {
  const counts: [number, number][] = AXES.map(() => [0, 0]);
  for (const m of marks) {
    const sides: (0 | 1 | undefined)[] = [];
    for (const lean of m.leans) sides[AXIS[lean][0]] = AXIS[lean][1];
    // The reader's own reason counts over the label on the choice.
    if (m.reason && Object.hasOwn(REASON_LEAN, m.reason)) {
      const [axis, side] = AXIS[REASON_LEAN[m.reason as Reason]];
      sides[axis] = side;
    }
    if (m.total >= ENOUGH) sides[2] = m.same >= m.most ? 0 : 1;
    sides.forEach((side, axis) => side !== undefined && counts[axis]![side]++);
  }
  return AXES.map((a, i) => ({ ...a, counts: counts[i]! }));
}

/** One walk in a few words, from the labels on the choices taken. */
export function instinct(leans: Lean[][]): string {
  const n = (x: Lean) => leans.filter((l) => l.includes(x)).length;
  const nerve = Math.sign(n('bold') - n('cautious'));
  const method = Math.sign(n('improvise') - n('rules'));
  if (!nerve) return method ? (method < 0 ? 'By the book' : 'Ready to improvise') : 'Takes each step as it comes';
  if (!method) return nerve < 0 ? 'Cautious under pressure' : 'Bold under pressure';
  if (nerve < 0) return method < 0 ? 'Cautious, and by the book' : 'Cautious, but ready to improvise';
  return method < 0 ? 'Bold, but within the rules' : 'Bold, and quick to improvise';
}

const glyph = (leans: Lean[]) => (leans.includes('bold') ? '◈' : leans.includes('cautious') ? '◇' : '○');

/** The result a reader can paste anywhere. It gives the shape of a walk and nothing about the story. */
export function shareCard(c: { site: string; edition: string | null; title: string; leans: Lean[][]; agreed: number | null; url: string }): string {
  const steps = c.leans.length;
  return [
    `${c.site}${c.edition ? ` ${c.edition}` : ''} — ${c.title}`,
    `${c.leans.map(glyph).join(' ')} · ${c.agreed === null ? `${steps} ${steps === 1 ? 'choice' : 'choices'}` : `Agreed with ${c.agreed}% of readers`}`,
    `My instinct: ${instinct(c.leans)}`,
    c.url,
  ].join('\n');
}
