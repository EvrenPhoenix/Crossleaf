import { LIMITS } from '../config';
import { citationMarks } from './markdown';
import { scanPrivacy } from './privacy';
import type { ForkDoc, JunctionDoc, PassageDoc, StateVar } from './schema';
import { countWords, plural } from './text';

/**
 * Checks that a story is complete and that every route through it ends. Pure and synchronous, so the same code runs live in the composer,
 * again on the server at submission, and over the seed content in the test suite.
 */
export interface Issue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  junctionId?: string;
  choiceId?: string;
}

export const junctionWords = (j: Pick<JunctionDoc, 'body' | 'choices'>) =>
  countWords(j.body, ...j.choices.map((c) => c.label));

const forkWords = (f: Pick<ForkDoc, 'body' | 'decision' | 'outcome'>) =>
  countWords(f.body, f.decision, f.outcome);

/** The name an author sees beside a step while writing. */
const stepName = (junctions: JunctionDoc[], i: number) => (i > 0 && i === junctions.length - 1 && !junctions[i]!.choices.length ? 'The ending' : `Step ${i + 1}`);

export function validatePassage(doc: PassageDoc): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Issue['level'], code: string, message: string, junctionId?: string, choiceId?: string) =>
    issues.push({ level, code, message, junctionId, choiceId });

  if (!doc.title.trim()) add('error', 'title', 'Give your story a title.');
  if (countWords(doc.standfirst) < 3) add('error', 'standfirst', 'Add a one-line summary, so people know what it is about.');

  const { junctions } = doc;
  const { min, max } = LIMITS.junctions;
  if (junctions.length < min) add('error', 'junction-count', 'A story needs at least one step and an ending.');
  else if (junctions.length > max) add('error', 'junction-count', `A story can have up to ${max} steps. This one has ${junctions.length}.`);

  validateState(doc.state, add);

  const byId = new Map(junctions.map((j, i) => [j.id, { j, i }]));
  if (byId.size !== junctions.length) add('error', 'duplicate-id', 'Two steps share the same ID.');
  const start = doc.start ? byId.get(doc.start) : undefined;
  if (junctions.length && !start) add('error', 'start', 'Choose which step the story opens with.');

  const vars = new Map(doc.state.map((v) => [v.key, v]));
  const choiceIds = new Set<string>();

  junctions.forEach((j, i) => {
    const step = stepName(junctions, i);
    const ending = !j.choices.length;
    const w = LIMITS.junctionWords;
    const words = junctionWords(j);
    if (!countWords(j.body)) add('error', 'length', `${step} is empty.`, j.id);
    else if (words < (ending ? LIMITS.endingWords : w.hardMin)) add('error', 'length', `${step} is only ${plural(words, 'word')} long. Say a little more.`, j.id);
    else if (words > w.hardMax) add('error', 'length', `${step} is ${words} words long. Trim it to ${w.max} or so, or split it in two.`, j.id);
    else if (!ending && words < w.min) add('warning', 'length', `${step} is quite short. Another sentence would help readers decide.`, j.id);
    else if (words > w.max) add('warning', 'length', `${step} is a little long. Around ${w.max} words is plenty.`, j.id);

    if (ending && j.id === doc.start) add('error', 'start-ending', `${step} opens the story, so it needs choices.`, j.id);
    else if (j.choices.length === 1) add('error', 'choice-count', `${step} has only one choice. Add another, or mark the step as an ending.`, j.id);
    else if (j.choices.length > LIMITS.choices.max) add('error', 'choice-count', `${step} has more than ${LIMITS.choices.max} choices.`, j.id);
    // A step nobody has got to yet is one thing to do, not one for every blank box.
    const blank = (c: JunctionDoc['choices'][number]) => !c.label.trim() && !c.outcome.trim() && !c.ending;
    const empty = j.choices.filter(blank).length;
    if (!ending && empty === j.choices.length) add('error', 'no-choices', `${step} has no choices yet. Say what they could do.`, j.id);
    if (!ending && j.choices.every((c) => c.requires.length)) {
      add('error', 'all-locked', `Every choice in ${step} has a condition, so a reader could get stuck. Leave one open to all.`, j.id);
    }
    const lengths = j.choices.map((c) => countWords(c.label)).filter(Boolean);
    if (lengths.length > 1 && Math.max(...lengths) > 12 && Math.max(...lengths) > 3 * Math.min(...lengths)) {
      add('warning', 'lopsided', `One choice in ${step} is far longer than another, which can give the answer away.`, j.id);
    }

    j.choices.forEach((c, n) => {
      const choice = `Choice ${n + 1} in ${step}`;
      const at = (level: Issue['level'], code: string, message: string) => add(level, code, message, j.id, c.id);
      if (choiceIds.has(c.id)) at('error', 'duplicate-id', 'Two choices share the same ID.');
      choiceIds.add(c.id);
      const linked = c.ending || !!c.next;
      if (blank(c)) return empty < j.choices.length && at('error', 'choice-label', `${choice} is empty. Fill it in${j.choices.length > 2 ? ' or remove it' : ''}.`);
      if (!c.label.trim()) at('error', 'choice-label', `${choice} has no words yet.`);
      if (!linked) at('error', 'dead-end', `${choice} does not lead anywhere yet.`);
      else if (c.ending && !countWords(c.outcome)) at('error', 'choice-outcome', `${choice} ends the story, but does not say how.`);
      else if (!c.ending && !byId.has(c.next!)) at('error', 'missing-target', `${choice} leads to a step that has been removed.`);
      else if (c.next === j.id && !c.effects.length) at('error', 'self-loop', `${choice} leads back to the same step with nothing changed.`);
      for (const e of c.effects) {
        const v = vars.get(e.key);
        if (!v) at('error', 'unknown-state', `${choice} changes a limit that has been removed.`);
        else if (!fits(v, e.value) || (e.op === 'add' && v.kind !== 'number')) at('error', 'state-kind', `${choice} gives ${v.label} the wrong kind of value.`);
      }
      for (const r of c.requires) {
        const v = vars.get(r.key);
        if (!v) at('error', 'unknown-state', `${choice} depends on a limit that has been removed.`);
        else if (!fits(v, r.value) || ((r.op === 'gte' || r.op === 'lte') && v.kind !== 'number')) at('error', 'state-kind', `${choice} compares ${v.label} with the wrong kind of value.`);
      }
    });

    const marks = citationMarks([j.body, ...j.choices.map((c) => c.outcome)].join(' '));
    for (const n of new Set(marks)) {
      if (n < 1 || n > doc.citations.length) add('error', 'citation-missing', `${step} mentions source ${n}, which is not in your list of sources.`, j.id);
    }
    if (doc.stamp === 'DOCUMENTED' && !ending) {
      if (!marks.length) add('warning', 'uncited', `${step} does not point to a source. Readers of a Documented story will look for one.`, j.id);
      if (!j.choices.some((c) => c.onRecord)) add('warning', 'on-record', `Mark which choice in ${step} was the one really made.`, j.id);
    }
  });

  if (start) checkGraph(doc, byId, start.j.id, add);
  checkSources(doc.stamp, doc.citations, add);
  checkPrivacy(
    doc.stamp,
    [doc.title, doc.standfirst, ...junctions.flatMap((j) => [j.title, j.body, ...j.choices.flatMap((c) => [c.label, c.outcome])])].join('\n'),
    add,
  );
  return issues;
}

type Add = (level: Issue['level'], code: string, message: string, junctionId?: string, choiceId?: string) => void;

const fits = (v: StateVar, value: unknown) =>
  v.kind === 'number' ? typeof value === 'number' : v.kind === 'flag' ? typeof value === 'boolean' : typeof value === 'string';

function validateState(state: StateVar[], add: Add) {
  if (state.length > LIMITS.stateVars) add('error', 'state-count', `Use no more than ${LIMITS.stateVars} limits.`);
  if (new Set(state.map((v) => v.key)).size !== state.length) add('error', 'state-duplicate', 'Two limits share the same name.');
  for (const v of state) {
    if (!v.label.trim()) add('error', 'state-label', 'One of your limits has no name.');
    if (!fits(v, v.initial)) add('error', 'state-kind', `The starting value of ${v.label || v.key} is the wrong kind.`);
    if (v.min !== undefined && v.max !== undefined && v.min > v.max) {
      add('error', 'state-range', `${v.label || v.key} has a minimum above its maximum.`);
    }
  }
}

function checkGraph(doc: PassageDoc, byId: Map<string, { j: JunctionDoc; i: number }>, start: string, add: Add) {
  const ends = (j: JunctionDoc) => !j.choices.length || j.choices.some((c) => c.ending);
  const targets = (j: JunctionDoc) => j.choices.filter((c) => !c.ending && c.next && byId.has(c.next)).map((c) => c.next!);

  // Breadth-first from the opening: what can be reached, and how soon an ending can come.
  const depth = new Map([[start, 1]]);
  let shortest = Infinity;
  for (const queue = [start]; queue.length; ) {
    const here = queue.shift()!;
    const { j } = byId.get(here)!;
    if (ends(j)) shortest = Math.min(shortest, depth.get(here)!);
    for (const t of targets(j)) {
      if (!depth.has(t)) {
        depth.set(t, depth.get(here)! + 1);
        queue.push(t);
      }
    }
  }
  for (const { j, i } of byId.values()) {
    if (!depth.has(j.id)) add('error', 'unreachable', `No choice leads to ${stepName(doc.junctions, i).replace('The', 'the')}. Send one there from an earlier step, or remove it.`, j.id);
  }

  // Backwards from every ending: any reachable step missing from this set is a trap.
  const canEnd = new Set(doc.junctions.filter(ends).map((j) => j.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const j of doc.junctions) {
      if (!canEnd.has(j.id) && targets(j).some((t) => canEnd.has(t))) {
        canEnd.add(j.id);
        grew = true;
      }
    }
  }
  if (!canEnd.size) {
    if (doc.junctions.length >= LIMITS.junctions.min) add('error', 'no-ending', 'The story never ends. Add an ending after your last step.');
  } else {
    for (const id of depth.keys()) {
      const j = byId.get(id)!.j;
      // An unfinished choice has already been mentioned, and is the likelier cause.
      if (!canEnd.has(id) && j.choices.every((c) => c.ending || c.next)) add('error', 'trap', `Readers who reach ${stepName(doc.junctions, byId.get(id)!.i)} can never get to an ending.`, id);
    }
    if (shortest < 2) add('warning', 'short-path', 'One choice in the first step ends the story straight away.');
  }

  // Depth-first: a link back to a step still on the stack closes a loop.
  const done = new Set<string>();
  const stack = new Set<string>();
  const reported = new Set<string>();
  const visit = (id: string) => {
    stack.add(id);
    const { j, i } = byId.get(id)!;
    for (const t of targets(j)) {
      if (stack.has(t)) {
        const key = `${id}>${t}`;
        if (!reported.has(key) && t !== id) {
          reported.add(key);
          add('warning', 'loop', `${stepName(doc.junctions, i)} can lead back to ${stepName(doc.junctions, byId.get(t)!.i)}. Make sure something has changed by the second visit.`, id);
        }
      } else if (!done.has(t)) visit(t);
    }
    stack.delete(id);
    done.add(id);
  };
  visit(start);
}

function checkSources(stamp: string, citations: { title: string; url: string; date: string }[], add: Add) {
  if (stamp === 'DOCUMENTED' && !citations.length) {
    add('error', 'no-sources', 'A Documented story needs at least one source. Add one, or choose another type of story.');
  }
  citations.forEach((c, i) => {
    if (!c.title.trim()) add('error', 'source-title', `Source ${i + 1} has no title.`);
    if (!c.date.trim()) add('warning', 'source-date', `Source ${i + 1} has no date.`);
  });
}

function checkPrivacy(stamp: string, text: string, add: Add) {
  for (const hit of scanPrivacy(text)) {
    add('warning', 'privacy', `This looks like ${hit.kind} (${hit.sample}). Remove it unless it is already public.`);
  }
  if (stamp === 'LIVED REPORT') {
    add('warning', 'privacy-reminder', 'Check that no reader could recognise a private person or a small employer.');
  }
}

export function validateFork(doc: ForkDoc): Issue[] {
  const issues: Issue[] = [];
  const add: Add = (level, code, message, junctionId, choiceId) => issues.push({ level, code, message, junctionId, choiceId });
  if (!doc.body.trim()) add('error', 'body', 'Tell readers what happened in your case.');
  const words = forkWords(doc);
  const w = LIMITS.forkWords;
  if (doc.body.trim() && words < w.hardMin) add('error', 'length', `This is only ${plural(words, 'word')} long. A few sentences will do.`);
  else if (words > w.hardMax) add('error', 'length', `This is ${words} words long. Trim it to ${w.max} or so.`);
  else if (doc.body.trim() && words < w.min) add('warning', 'length', 'This is quite short. Another sentence or two would help readers.');
  else if (words > w.max) add('warning', 'length', `This is a little long. Around ${w.max} words is plenty.`);
  for (const c of doc.choices) {
    if (!c.label.trim() || countWords(c.outcome) < 4) add('error', 'choice', 'Each extra choice needs two things: the choice itself, and what happened after it.', undefined, c.id);
  }
  if (doc.choices.length === 1) add('warning', 'choice-count', 'Readers need at least two choices. Add a second one, or remove this one.');
  for (const n of new Set(citationMarks([doc.body, doc.decision, doc.outcome].join(' ')))) {
    if (n < 1 || n > doc.citations.length) add('error', 'citation-missing', `You mention source ${n}, which is not in your list of sources.`);
  }
  checkSources(doc.stamp, doc.citations, add);
  checkPrivacy(doc.stamp, [doc.title, doc.body, doc.decision, doc.outcome].join('\n'), add);
  return issues;
}

export const hasErrors = (issues: readonly Issue[]) => issues.some((i) => i.level === 'error');
