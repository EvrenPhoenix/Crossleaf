import { LIMITS } from '../config';
import { citationMarks } from './markdown';
import { scanPrivacy } from './privacy';
import type { ForkDoc, JunctionDoc, PassageDoc, StateVar } from './schema';
import { countWords } from './text';

/**
 * The Dead-End & Loop Validator. Pure and synchronous, so the same code runs live in the composer,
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

export const forkWords = (f: Pick<ForkDoc, 'body' | 'decision' | 'outcome'>) =>
  countWords(f.body, f.decision, f.outcome);

const name = (j: JunctionDoc, i: number) => (j.title.trim() ? `‘${j.title.trim()}’` : `Junction ${i + 1}`);

export function validatePassage(doc: PassageDoc): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Issue['level'], code: string, message: string, junctionId?: string, choiceId?: string) =>
    issues.push({ level, code, message, junctionId, choiceId });

  if (!doc.title.trim()) add('error', 'title', 'Give the Passage a title.');
  if (countWords(doc.standfirst) < 8) add('error', 'standfirst', 'Write a standfirst of a sentence or two, at least eight words.');
  if (!doc.domain.trim()) add('error', 'domain', 'Name the trade or field, such as ‘Water leakage’.');

  const { junctions } = doc;
  if (junctions.length < LIMITS.junctions.min || junctions.length > LIMITS.junctions.max) {
    add('error', 'junction-count', `A Passage has ${LIMITS.junctions.min} to ${LIMITS.junctions.max} Junctions; this has ${junctions.length}.`);
  }

  validateState(doc.state, add);

  const byId = new Map(junctions.map((j, i) => [j.id, { j, i }]));
  if (byId.size !== junctions.length) add('error', 'duplicate-id', 'Two Junctions share the same ID.');
  const start = doc.start ? byId.get(doc.start) : undefined;
  if (junctions.length && !start) add('error', 'start', 'Choose the opening Junction.');

  const vars = new Map(doc.state.map((v) => [v.key, v]));
  const choiceIds = new Set<string>();

  junctions.forEach((j, i) => {
    const label = name(j, i);
    if (!j.title.trim()) add('error', 'junction-title', `Junction ${i + 1} needs a title.`, j.id);
    const words = junctionWords(j);
    const w = LIMITS.junctionWords;
    if (words < w.hardMin || words > w.hardMax) {
      add('error', 'length', `${label} is ${words} words. Aim for ${w.min} to ${w.max}.`, j.id);
    } else if (words < w.min || words > w.max) {
      add('warning', 'length', `${label} is ${words} words, just outside ${w.min} to ${w.max}.`, j.id);
    }
    if (j.choices.length < LIMITS.choices.min || j.choices.length > LIMITS.choices.max) {
      add('error', 'choice-count', `${label} needs ${LIMITS.choices.min} to ${LIMITS.choices.max} choices.`, j.id);
    }
    if (j.choices.length && j.choices.every((c) => c.requires.length)) {
      add('error', 'all-locked', `Every choice at ${label} has a condition, so a reader could be stranded. Leave one open.`, j.id);
    }
    const lengths = j.choices.map((c) => countWords(c.label)).filter(Boolean);
    if (lengths.length > 1 && Math.max(...lengths) > 12 && Math.max(...lengths) > 3 * Math.min(...lengths)) {
      add('warning', 'lopsided', `One choice at ${label} is far longer than another, which can give the answer away.`, j.id);
    }

    for (const c of j.choices) {
      if (choiceIds.has(c.id)) add('error', 'duplicate-id', 'Two choices share the same ID.', j.id, c.id);
      choiceIds.add(c.id);
      const quoted = c.label.trim() ? `‘${c.label.trim()}’` : 'An unlabelled choice';
      if (!c.label.trim()) add('error', 'choice-label', `A choice at ${label} has no wording.`, j.id, c.id);
      if (countWords(c.outcome) < 8) add('error', 'choice-outcome', `${quoted} needs an outcome: say what happened next.`, j.id, c.id);
      if (!c.ending && !c.next) {
        add('error', 'dead-end', `${quoted} goes nowhere. Link it to a Junction or mark it as an ending.`, j.id, c.id);
      } else if (!c.ending && !byId.has(c.next!)) {
        add('error', 'missing-target', `${quoted} leads to a Junction that no longer exists.`, j.id, c.id);
      } else if (c.next === j.id && !c.effects.length) {
        add('error', 'self-loop', `${quoted} returns to the same Junction with nothing changed.`, j.id, c.id);
      }
      for (const e of c.effects) {
        const v = vars.get(e.key);
        if (!v) add('error', 'unknown-state', `${quoted} changes ‘${e.key}’, which is not one of the constraints.`, j.id, c.id);
        else if (!fits(v, e.value) || (e.op === 'add' && v.kind !== 'number')) {
          add('error', 'state-kind', `${quoted} gives ${v.label} a value of the wrong kind.`, j.id, c.id);
        }
      }
      for (const r of c.requires) {
        const v = vars.get(r.key);
        if (!v) add('error', 'unknown-state', `${quoted} depends on ‘${r.key}’, which is not one of the constraints.`, j.id, c.id);
        else if (!fits(v, r.value) || ((r.op === 'gte' || r.op === 'lte') && v.kind !== 'number')) {
          add('error', 'state-kind', `${quoted} compares ${v.label} with a value of the wrong kind.`, j.id, c.id);
        }
      }
    }

    const marks = citationMarks([j.body, ...j.choices.map((c) => c.outcome)].join(' '));
    for (const n of new Set(marks)) {
      if (n < 1 || n > doc.citations.length) add('error', 'citation-missing', `${label} cites source ${n}, which is not in the list.`, j.id);
    }
    if (doc.stamp === 'DOCUMENTED' && !marks.length) {
      add('warning', 'uncited', `${label} makes no citation. DOCUMENTED Passages should show their sources.`, j.id);
    }
    if (doc.stamp === 'DOCUMENTED' && !j.choices.some((c) => c.onRecord)) {
      add('warning', 'on-record', `Mark which choice at ${label} is the one on record.`, j.id);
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
  if (state.length > LIMITS.stateVars) add('error', 'state-count', `Use no more than ${LIMITS.stateVars} constraints.`);
  if (new Set(state.map((v) => v.key)).size !== state.length) add('error', 'state-duplicate', 'Two constraints share the same name.');
  for (const v of state) {
    if (!v.label.trim()) add('error', 'state-label', 'A constraint has no label.');
    if (!fits(v, v.initial)) add('error', 'state-kind', `The starting value of ${v.label || v.key} is the wrong kind.`);
    if (v.min !== undefined && v.max !== undefined && v.min > v.max) {
      add('error', 'state-range', `${v.label || v.key} has a minimum above its maximum.`);
    }
  }
}

function checkGraph(doc: PassageDoc, byId: Map<string, { j: JunctionDoc; i: number }>, start: string, add: Add) {
  const targets = (j: JunctionDoc) => j.choices.filter((c) => !c.ending && c.next && byId.has(c.next)).map((c) => c.next!);

  // Breadth-first from the opening: what can be reached, and how soon an ending can come.
  const depth = new Map([[start, 1]]);
  let shortest = Infinity;
  for (const queue = [start]; queue.length; ) {
    const here = queue.shift()!;
    const { j } = byId.get(here)!;
    if (j.choices.some((c) => c.ending)) shortest = Math.min(shortest, depth.get(here)!);
    for (const t of targets(j)) {
      if (!depth.has(t)) {
        depth.set(t, depth.get(here)! + 1);
        queue.push(t);
      }
    }
  }
  for (const { j, i } of byId.values()) {
    if (!depth.has(j.id)) add('error', 'unreachable', `No path leads to ${name(j, i)}.`, j.id);
  }

  // Backwards from every ending: any reachable Junction missing from this set is a trap.
  const canEnd = new Set(doc.junctions.filter((j) => j.choices.some((c) => c.ending)).map((j) => j.id));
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
    add('error', 'no-ending', 'No choice is marked as an ending, so the Passage never finishes.');
  } else {
    for (const id of depth.keys()) {
      const { j, i } = byId.get(id)!;
      if (!canEnd.has(id)) add('error', 'trap', `Readers who reach ${name(j, i)} can never finish.`, id);
    }
    if (shortest < 3) add('warning', 'short-path', `One route ends after ${shortest} Junction${shortest === 1 ? '' : 's'}. Three or more reads better.`);
  }

  // Depth-first: an edge back to a Junction still on the stack closes a loop.
  const done = new Set<string>();
  const stack = new Set<string>();
  const reported = new Set<string>();
  const visit = (id: string) => {
    stack.add(id);
    const { j, i } = byId.get(id)!;
    for (const t of targets(j)) {
      if (stack.has(t)) {
        const key = `${id}>${t}`;
        const to = byId.get(t)!;
        if (!reported.has(key) && t !== id) {
          reported.add(key);
          add('warning', 'loop', `${name(j, i)} can lead back to ${name(to.j, to.i)}. Make sure something has changed by the second visit.`, id);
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
    add('error', 'no-sources', 'DOCUMENTED needs at least one source. If there is none, stamp it LIVED REPORT or SCENARIO.');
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
    add('warning', 'privacy-reminder', 'LIVED REPORT: check that no private person or small employer could be recognised.');
  }
}

export function validateFork(doc: ForkDoc): Issue[] {
  const issues: Issue[] = [];
  const add: Add = (level, code, message, junctionId, choiceId) => issues.push({ level, code, message, junctionId, choiceId });
  if (!doc.title.trim()) add('error', 'title', 'Give the Fork a headline.');
  if (!doc.body.trim()) add('error', 'body', 'Say what was different.');
  if (!doc.decision.trim()) add('error', 'decision', 'Say what was decided.');
  if (!doc.outcome.trim()) add('error', 'outcome', 'Say what happened.');
  const words = forkWords(doc);
  const w = LIMITS.forkWords;
  if (words < w.hardMin || words > w.hardMax) add('error', 'length', `This Fork is ${words} words. Aim for ${w.min} to ${w.max}.`);
  else if (words < w.min || words > w.max) add('warning', 'length', `This Fork is ${words} words, just outside ${w.min} to ${w.max}.`);
  for (const c of doc.choices) {
    if (!c.label.trim() || countWords(c.outcome) < 4) add('error', 'choice', 'Each follow-up choice needs both wording and an outcome.', undefined, c.id);
  }
  if (doc.choices.length === 1) add('warning', 'choice-count', 'A single follow-up choice is not much of a choice. Add a second or remove it.');
  for (const n of new Set(citationMarks([doc.body, doc.decision, doc.outcome].join(' ')))) {
    if (n < 1 || n > doc.citations.length) add('error', 'citation-missing', `The text cites source ${n}, which is not in the list.`);
  }
  checkSources(doc.stamp, doc.citations, add);
  checkPrivacy(doc.stamp, [doc.title, doc.body, doc.decision, doc.outcome].join('\n'), add);
  return issues;
}

export const hasErrors = (issues: readonly Issue[]) => issues.some((i) => i.level === 'error');
