import type { Disclosure, Stamp } from './schema';

/** What people are shown in place of the stored values. Kept apart from the schema so the browser need not load it. */
export const STAMP_LABEL: Record<Stamp, string> = { DOCUMENTED: 'Documented', 'LIVED REPORT': 'Lived Report', SCENARIO: 'Scenario' };
/** How a piece was written, in its author's words. */
export const DISCLOSURE_LABEL: Record<Disclosure, string> = {
  'human-written': 'I wrote it myself',
  'human-edited with AI assistance': 'I wrote it with some help from AI',
  'translated with AI': 'It was translated with AI',
};

/** What a choice says about the person who makes it: at most one side of each pair. */
export const LEANS = [['cautious', 'bold'], ['rules', 'improvise']] as const;
export type Lean = (typeof LEANS)[number][number];
