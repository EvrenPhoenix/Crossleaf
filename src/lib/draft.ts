import { randomId } from './crypto';
import type { Choice, JunctionDoc, PassageDoc } from './schema';

/**
 * How a story joins itself up while it is being written. Steps follow one another down the page, and a choice goes on to
 * the next step unless its author says otherwise, so nobody has to think about links to write a story.
 */
export const newChoice = (): Choice => ({ id: `ch_${randomId()}`, label: '', outcome: '', next: null, ending: false, onRecord: false, effects: [], requires: [], leans: [] });
export const newStep = (): JunctionDoc => ({ id: `jn_${randomId()}`, title: '', body: '', choices: [newChoice(), newChoice()], links: [] });
export const newEnding = (): JunctionDoc => ({ ...newStep(), choices: [] });
/** A step with nothing to choose is where a story ends. */
export const isEnding = (j: JunctionDoc | undefined): boolean => !!j && !j.choices.length;

/**
 * Joins the steps up again after they have been added to, moved or removed. A choice that simply went on to the next
 * step still does. One sent somewhere on purpose keeps going there, for as long as that step exists.
 */
export function follow(before: JunctionDoc[], after: JunctionDoc[]): JunctionDoc[] {
  const used = new Map(before.map((j, i) => [j.id, before[i + 1]?.id]));
  const here = new Set(after.map((j) => j.id));
  return after.map((j, i) => {
    const next = after[i + 1]?.id ?? null;
    const stale = (c: Choice) => !c.ending && c.next !== next && (!c.next || c.next === used.get(j.id) || !here.has(c.next));
    return j.choices.some(stale) ? { ...j, choices: j.choices.map((c) => (stale(c) ? { ...c, next } : c)) } : j;
  });
}

/** Adds steps where the writing stops: after the last step, and before the ending if there is one. */
export function append(steps: JunctionDoc[], step: JunctionDoc): JunctionDoc[] {
  const end = steps.length > 1 && isEnding(steps.at(-1)) ? steps.length - 1 : steps.length;
  return [...steps.slice(0, end), step, ...steps.slice(end)];
}

/** Gives one choice a step of its own. Every other choice keeps going where it went. */
export function branch(steps: JunctionDoc[], from: string, choice: string, step: JunctionDoc): JunctionDoc[] {
  const list = append(steps, step);
  const next = list[list.indexOf(step) + 1]?.id ?? null;
  return list.map((j) => {
    if (j === step) return { ...j, choices: j.choices.map((c) => ({ ...c, next })) };
    return j.id === from ? { ...j, choices: j.choices.map((c) => (c.id === choice ? { ...c, next: step.id, ending: false } : c)) } : j;
  });
}

/** What a new story opens with: one step, two choices and an ending, already joined. */
export function starter(title = ''): PassageDoc {
  const steps = follow([], [newStep(), newEnding()]);
  return { title, standfirst: '', pillar: 'trades', domain: '', setting: '', stamp: 'SCENARIO', aiDisclosure: 'human-written', state: [], start: steps[0]!.id, citations: [], junctions: steps };
}
