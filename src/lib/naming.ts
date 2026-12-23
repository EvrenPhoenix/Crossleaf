import type { ForkDoc, PassageDoc } from './schema';
import { excerpt, stripMarkdown } from './text';

/** A name for writing that was not given one: its first sentence, shortened. Lists and search need something to show. */
export function autoTitle(body: string): string {
  const plain = stripMarkdown(body).replace(/\s+/g, ' ').trim();
  return excerpt(plain.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? plain, 70).replace(/\.$/, '');
}
/** One line about a story that was not given one: as many of its opening sentences as fit, and never half of one if that can be helped. */
export function summaryOf(body: string, max = 140): string {
  const plain = stripMarkdown(body).replace(/\s+/g, ' ').trim();
  let line = '';
  for (const [sentence] of plain.matchAll(/.+?[.!?]+(?=\s|$)\s*/g)) {
    if ((line + sentence).trim().length > max) break;
    line += sentence;
  }
  return line.trim() || excerpt(plain, max);
}
/** True when the title only repeats how the text begins, so the page need not print it twice. */
export const isAutoTitle = (title: string, body: string) => !title.trim() || title === autoTitle(body);

export const nameSteps = (doc: PassageDoc): PassageDoc => ({
  ...doc,
  junctions: doc.junctions.map((j) => (j.title.trim() ? j : { ...j, title: autoTitle(j.body) })),
});

/**
 * A Fork is one account and, if the author likes, a word of advice. Older ones also hold the decision on its own,
 * and are still shown under the headings they were written for.
 */
export const forkParts = (f: Pick<ForkDoc, 'body' | 'decision' | 'outcome'>): { heading: string | null; text: string }[] =>
  [
    { heading: null, text: f.body },
    { heading: 'What was decided', text: f.decision },
    { heading: f.decision.trim() ? 'What happened' : 'Looking back', text: f.outcome },
  ].filter((p) => p.text.trim());
