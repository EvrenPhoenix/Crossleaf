import { outOf } from '../views/parts';
import type { Backlink, Card, JunctionRecord } from '../db/junctions';
import { forkDoc } from '../db/junctions';
import type { PassageRecord } from '../db/passages';
import type { JunctionDoc, PassageDoc } from '../lib/schema';
import { excerpt } from '../lib/text';
import type { PathRow } from '../views/read';
import { material } from './material';

/** Builds the user message for each feature from stored records, never from text posted to the AI route. */

export const passagePrompt = (doc: PassageDoc) =>
  material('draft Passage', {
    title: doc.title,
    standfirst: doc.standfirst,
    stamp: doc.stamp,
    field: doc.domain,
    setting: doc.setting,
    constraints: doc.state,
    sources: doc.citations.map((c, i) => ({ number: i + 1, ...c })),
    opening: title(doc, doc.start),
    junctions: doc.junctions.map((j) => ({
      title: j.title,
      situation: j.body,
      choices: j.choices.map((c) => ({
        label: c.label,
        outcome: c.outcome,
        effects: c.effects,
        onlyIf: c.requires,
        leadsTo: c.ending ? 'the end' : title(doc, c.next),
        onRecord: c.onRecord || undefined,
      })),
    })),
  });
const title = (doc: PassageDoc, id: string | null) => doc.junctions.find((j) => j.id === id)?.title ?? 'nowhere';

export const forkPrompt = (r: JunctionRecord) => {
  const { choices, citations, ...rest } = forkDoc(r);
  return material('Fork', {
    ...rest,
    links: undefined,
    branchesFrom: r.fork?.parent?.title,
    sources: citations.map((c, i) => ({ number: i + 1, ...c })),
    followUpChoices: choices.map(({ label, outcome }) => ({ label, outcome })),
  });
};

export const translatePrompt = (j: Pick<JunctionDoc, 'title' | 'body' | 'choices'>) =>
  material('Junction to translate', {
    title: j.title,
    body: j.body,
    choices: j.choices.map(({ id, label, outcome }) => ({ id, label, outcome })),
  });

export const glossaryPrompt = (domain: string, j: Pick<JunctionDoc, 'title' | 'body' | 'choices'>) =>
  material('Junction', { field: domain, title: j.title, situation: j.body, choices: j.choices.map((c) => c.label) });

export const crosslinkPrompt = (subject: { title: string; body: string; domain: string }, candidates: Card[]) =>
  [
    material('subject', { title: subject.title, field: subject.domain, text: subject.body }),
    material('candidates', candidates.map((c) => ({ id: c.id, title: c.title, field: c.domain, stamp: c.stamp, text: excerpt(c.body, 320) }))),
  ].join('\n');

export const debriefPrompt = (p: PassageRecord, rows: PathRow[], links: Backlink[]) =>
  material('path', {
    passage: p.doc.title,
    stamp: p.doc.stamp,
    steps: rows.map((r) => ({
      junction: r.step.junction.title,
      options: r.step.junction.choices.map((c) => c.label),
      chose: r.step.choice.label,
      outcome: excerpt(r.step.choice.outcome, 300),
      shareOfReaders: `${r.share}% of ${outOf(r)}`,
      withLargestGroup: r.same,
    })),
    constraintsAtTheEnd: rows.at(-1)?.step.after,
    relatedForks: links.slice(0, 4).map((l) => l.card.title),
  });

export const searchPrompt = (q: string) => material('search query', q.slice(0, 200));

export const triagePrompt = (entry: string, reports: string[]) =>
  [entry, reports.length ? material('reader reports', reports) : ''].filter(Boolean).join('\n');
