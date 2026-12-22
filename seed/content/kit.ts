import type { Pillar } from '../../src/config';
import type { Choice, Citation, Effect, ForkType, JunctionDoc, Link, PassageDoc, Stamp, StateVar } from '../../src/lib/schema';

/** A compact way to write seed content. IDs are derived from position, so running the seed twice changes nothing. */
export interface SeedAuthor {
  id: string;
  handle: string;
  name: string;
  bio: string;
}
export interface SeedPassage {
  id: string;
  slug: string;
  author: string;
  published: string;
  doc: PassageDoc;
  /** Illustrative first-visit figures by choice ID. */
  splits: Record<string, number>;
}
export interface SeedFork {
  id: string;
  author: string;
  published: string;
  parent: string;
  /** Position of the parent's choice this Fork answers, if it answers one. */
  choice?: number;
  type: ForkType;
  stamp: Stamp;
  title: string;
  domain: string;
  body: string;
  decision: string;
  outcome: string;
  citations?: Citation[];
  choices?: { label: string; outcome: string }[];
  links?: Link[];
}

type Changes = Record<string, number | string | boolean>;
interface Opt {
  label: string;
  outcome: string;
  /** A Junction ID, or null for an ending. */
  to: string | null;
  split: number;
  change?: Changes;
  requires?: Choice['requires'];
  onRecord?: boolean;
}
interface Spec {
  id: string;
  title: string;
  body: string;
  options: Opt[];
  links?: Link[];
}

const tidy = (s: string) => s.trim().replace(/[ \t]*\n[ \t]*/g, '\n').replace(/([^\n])\n(?!\n)/g, '$1 ');

export function passage(p: {
  id: string;
  slug: string;
  author: string;
  published: string;
  title: string;
  standfirst: string;
  pillar: Pillar;
  domain: string;
  setting: string;
  stamp: Stamp;
  state: StateVar[];
  citations?: Citation[];
  junctions: Spec[];
}): SeedPassage {
  const splits: Record<string, number> = {};
  const effects = (change: Changes = {}): Effect[] =>
    Object.entries(change).map(([key, value]) => ({ key, op: typeof value === 'number' ? 'add' : 'set', value }));
  const junctions = p.junctions.map(
    (j): JunctionDoc => ({
      id: j.id,
      title: j.title,
      body: tidy(j.body),
      links: j.links ?? [],
      choices: j.options.map((o, i) => {
        const id = `${j.id}-${'abcd'[i]}`;
        splits[id] = o.split;
        return {
          id,
          label: o.label,
          outcome: tidy(o.outcome),
          next: o.to,
          ending: o.to === null,
          onRecord: o.onRecord ?? false,
          effects: effects(o.change),
          requires: o.requires ?? [],
        };
      }),
    }),
  );
  return {
    id: p.id,
    slug: p.slug,
    author: p.author,
    published: p.published,
    splits,
    doc: {
      title: p.title,
      standfirst: tidy(p.standfirst),
      pillar: p.pillar,
      domain: p.domain,
      setting: p.setting,
      stamp: p.stamp,
      // The closest standard label. The interface adds that seed entries were drafted with AI.
      aiDisclosure: 'human-edited with AI assistance',
      state: p.state,
      start: p.junctions[0]!.id,
      citations: p.citations ?? [],
      junctions,
    },
  };
}
export const fork = (f: SeedFork): SeedFork => ({ ...f, body: tidy(f.body), decision: tidy(f.decision), outcome: tidy(f.outcome) });
export const ref = (to: string, type: Link['type'] = 'REFERENCES'): Link => ({ to, type, title: '' });
