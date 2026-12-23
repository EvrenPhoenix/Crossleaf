// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/**
 * Compiles seed/content into one SQL file of upserts. It is safe to run any number of times: IDs and dates are
 * fixed, reader counts are never touched and an entry that a moderator has since hidden stays hidden.
 * Usage: node scripts/seed.ts   then   wrangler d1 execute DB --file seed/generated/seed.sql
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as content from '../seed/content/index.ts';

const quote = (v: unknown) =>
  v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? '1' : '0') : `'${String(v).replaceAll("'", "''")}'`;

/** An upsert that leaves the columns named in `keep` alone when the row already exists. */
function upsert(table: string, key: string, row: Record<string, unknown>, keep: string[] = []) {
  const cols = Object.keys(row);
  const set = cols.filter((c) => c !== key && !keep.includes(c)).map((c) => `${c} = excluded.${c}`);
  return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => quote(row[c])).join(', ')}) ON CONFLICT (${key}) DO ${set.length ? `UPDATE SET ${set.join(', ')}` : 'NOTHING'};`;
}

/** One SQL statement per entry. */
export function compile({ authors, passages, forks }: Pick<typeof content, 'authors' | 'passages' | 'forks'>): string[] {
  const out: string[] = [];
  const authorId = new Map(authors.map((a) => [a.handle, a.id]));
  const time = (day: string) => Date.parse(`${day}T09:00:00Z`);
  const lifecycle = ['status', 'created_at', 'published_at'];
  const edges: string[] = [];
  const edge = (from: string, to: string, type: string, choice: string | null, at: number) => {
    const id = `ed_seed_${from}_${to}_${type}_${choice ?? ''}`;
    edges.push(upsert('junction_edges', 'id', { id, from_id: from, to_id: to, type, choice_id: choice, created_at: at }));
  };

  for (const a of authors) {
    out.push(
      upsert('users', 'id', { id: a.id, handle: a.handle, display_name: a.name, bio: a.bio, standing: 'trusted', is_seed: 1, created_at: time('2026-12-01') }, ['created_at', 'standing']),
    );
  }

  for (const p of passages) {
    const { doc } = p;
    const at = time(p.published);
    out.push(
      upsert('passages', 'id', {
        id: p.id, slug: p.slug, author_id: authorId.get(p.author), title: doc.title, standfirst: doc.standfirst, pillar: doc.pillar,
        domain: doc.domain, setting: doc.setting, stamp: doc.stamp, ai_disclosure: doc.aiDisclosure, ai_floor: doc.aiDisclosure,
        state_schema: JSON.stringify(doc.state), citations: JSON.stringify(doc.citations), start_id: doc.start,
        status: 'published', is_seed: 1, created_at: at, updated_at: at, published_at: at,
      }, lifecycle),
    );
    doc.junctions.forEach((j, position) =>
      out.push(upsert('junctions', 'id', { id: j.id, kind: 'passage', passage_id: p.id, position, title: j.title, body: j.body, is_seed: 1, created_at: at, updated_at: at }, lifecycle)),
    );
    for (const j of doc.junctions) {
      j.choices.forEach((c, position) => {
        out.push(
          upsert('choices', 'id', {
            id: c.id, junction_id: j.id, position, label: c.label, outcome: c.outcome, next_id: c.next, ending: c.ending, on_record: c.onRecord,
            effects: JSON.stringify(c.effects), requires: JSON.stringify(c.requires), leans: JSON.stringify(c.leans),
          }),
        );
        if (c.next) edge(j.id, c.next, 'LEADS_TO', c.id, at);
      });
      for (const l of j.links) edge(j.id, l.to, l.type, null, at);
    }
  }

  for (const f of forks) {
    const at = time(f.published);
    out.push(
      upsert('junctions', 'id', {
        id: f.id, kind: 'fork', title: f.title, body: f.body, decision: f.decision, outcome: f.outcome, author_id: authorId.get(f.author),
        domain: f.domain, stamp: f.stamp, ai_disclosure: 'human-edited with AI assistance', ai_floor: 'human-edited with AI assistance',
        citations: JSON.stringify(f.citations ?? []), status: 'published', is_seed: 1, created_at: at, updated_at: at, published_at: at,
      }, lifecycle),
    );
    f.choices?.forEach((c, position) =>
      out.push(upsert('choices', 'id', { id: `${f.id}_${position}`, junction_id: f.id, position, label: c.label, outcome: c.outcome, ending: 1 })),
    );
    const choice = f.choice === undefined ? null : `${f.parent}-${'abcd'[f.choice]}`;
    if (f.type === 'FORKS_INTO') edge(f.parent, f.id, f.type, choice, at);
    else edge(f.id, f.parent, f.type, choice, at);
    f.links?.forEach((l, i) => edge(f.id, l.to, l.type, null, at + 1 + i));
  }

  // Edges come last, once every Junction exists. Old seed edges go first so that a removed link disappears.
  return [...out, `DELETE FROM junction_edges WHERE id LIKE 'ed_seed_%';`, ...edges];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = new URL('..', import.meta.url).pathname;
  mkdirSync(`${root}seed/generated`, { recursive: true });
  writeFileSync(`${root}seed/generated/seed.sql`, `${compile(content).join('\n')}\n`);
  console.log(`Compiled ${content.passages.length} Passages and ${content.forks.length} Forks`);
}
