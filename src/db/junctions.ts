import type { Pillar } from '../config';
import { randomId } from '../lib/crypto';
import type { Choice, Citation, Disclosure, EdgeType, ForkDoc, ForkType, Link, Stamp } from '../lib/schema';
import { all, type Author, type DB, json, type Statement, type Status } from './core';
import { type ChoiceRow, edge, toChoice, upsertChoice } from './passages';

export interface Card {
  id: string;
  kind: 'passage' | 'fork';
  title: string;
  body: string;
  position: number;
  passage: { id: string; slug: string; title: string; pillar: Pillar } | null;
  domain: string;
  stamp: Stamp;
  aiDisclosure: Disclosure;
  status: Status;
  isSeed: boolean;
  publishedAt: number | null;
  updatedAt: number;
  author: Author;
}
interface CardRow {
  id: string;
  kind: 'passage' | 'fork';
  title: string;
  body: string;
  position: number;
  passage_id: string | null;
  passage_slug: string;
  passage_title: string;
  pillar: Pillar;
  domain: string;
  stamp: Stamp;
  ai_disclosure: Disclosure;
  status: Status;
  is_seed: number;
  published_at: number | null;
  updated_at: number;
  author_id: string;
  author_handle: string;
  author_name: string;
}
export const toCard = (r: CardRow): Card => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  position: r.position,
  passage: r.passage_id ? { id: r.passage_id, slug: r.passage_slug, title: r.passage_title, pillar: r.pillar } : null,
  domain: r.domain,
  stamp: r.stamp,
  aiDisclosure: r.ai_disclosure,
  status: r.status,
  isSeed: !!r.is_seed,
  publishedAt: r.published_at,
  updatedAt: r.updated_at,
  author: { id: r.author_id, handle: r.author_handle, name: r.author_name },
});

export interface JunctionRecord {
  card: Card;
  choices: Choice[];
  /** Present for Forks. */
  fork: {
    decision: string;
    outcome: string;
    citations: Citation[];
    reviewNote: string;
    aiFloor: Disclosure | null;
    updatedAt: number;
    /** The Junction this Fork was attached to, and how. */
    parent: { id: string; title: string; type: ForkType; choiceId: string | null } | null;
    links: Link[];
  } | null;
}

export async function junctionById(db: DB, id: string): Promise<JunctionRecord | null> {
  const [cards, choices, extra, edges] = await db.batch<unknown>([
    db.prepare('SELECT * FROM junction_cards WHERE id = ?').bind(id),
    db.prepare('SELECT * FROM choices WHERE junction_id = ? ORDER BY position').bind(id),
    db.prepare(`SELECT decision, outcome, citations, review_note, ai_floor, updated_at FROM junctions WHERE id = ?`).bind(id),
    // The parent edge is always written first, so the oldest one identifies it.
    db
      .prepare(
        `SELECT e.type, e.choice_id, k.id, k.title FROM junction_edges e
         JOIN junction_cards k ON k.id = CASE WHEN e.from_id = ?1 THEN e.to_id ELSE e.from_id END
         WHERE (e.to_id = ?1 AND e.type = 'FORKS_INTO') OR (e.from_id = ?1 AND e.type IN ('CONTRADICTS', 'REFERENCES'))
         ORDER BY e.created_at, e.rowid`,
      )
      .bind(id),
  ]);
  const row = cards!.results[0] as CardRow | undefined;
  if (!row) return null;
  const x = extra!.results[0] as {
    decision: string; outcome: string; citations: string; review_note: string; ai_floor: Disclosure | null; updated_at: number;
  };
  const linked = edges!.results as { type: ForkType; choice_id: string | null; id: string; title: string }[];
  const [parent, ...rest] = linked;
  return {
    card: toCard(row),
    choices: (choices!.results as ChoiceRow[]).map(toChoice),
    fork:
      row.kind === 'fork'
        ? {
            decision: x.decision,
            outcome: x.outcome,
            citations: json(x.citations, []),
            reviewNote: x.review_note,
            aiFloor: x.ai_floor,
            updatedAt: x.updated_at,
            parent: parent ? { id: parent.id, title: parent.title, type: parent.type, choiceId: parent.choice_id } : null,
            links: rest
              .filter((l) => l.type !== 'FORKS_INTO')
              .map((l) => ({ to: l.id, type: l.type as Link['type'], title: l.title })),
          }
        : null,
  };
}

export const forkDoc = (r: JunctionRecord): ForkDoc => ({
  title: r.card.title,
  body: r.card.body,
  decision: r.fork!.decision,
  outcome: r.fork!.outcome,
  domain: r.card.domain,
  type: r.fork!.parent?.type ?? 'FORKS_INTO',
  stamp: r.card.stamp,
  aiDisclosure: r.card.aiDisclosure,
  citations: r.fork!.citations,
  choices: r.choices.map(({ id, label, outcome }) => ({ id, label, outcome })),
  links: r.fork!.links,
});

export interface Backlink {
  type: EdgeType;
  direction: 'out' | 'in';
  choiceId: string | null;
  card: Card;
}

/** Every live edge touching a Junction. The two halves each use one endpoint index. */
export async function backlinks(db: DB, id: string): Promise<Backlink[]> {
  const rows = await all<CardRow & { type: EdgeType; direction: 'out' | 'in'; choice_id: string | null }>(
    db
      .prepare(
        `SELECT 'out' AS direction, e.type, e.choice_id, k.* FROM junction_edges e JOIN junction_cards k ON k.id = e.to_id
           WHERE e.from_id = ?1 AND k.status = 'published'
         UNION ALL
         SELECT 'in', e.type, e.choice_id, k.* FROM junction_edges e JOIN junction_cards k ON k.id = e.from_id
           WHERE e.to_id = ?1 AND k.status = 'published'
         ORDER BY published_at LIMIT 200`,
      )
      .bind(id),
  );
  const seen = new Set<string>();
  return rows
    .map((r) => ({ type: r.type, direction: r.direction, choiceId: r.choice_id, card: toCard(r) }))
    .filter((b) => {
      const key = `${b.direction}${b.type}${b.card.id}`;
      return !seen.has(key) && seen.add(key);
    });
}

/** Counts of Forks per Junction, for a set of Junctions. */
export async function forkCounts(db: DB, ids: string[]): Promise<Map<string, number>> {
  const rows = await all<{ id: string; n: number }>(
    db
      .prepare(
        `SELECT w.value AS id, COUNT(DISTINCT k.id) AS n FROM json_each(?1) w
         JOIN junction_edges e ON (e.from_id = w.value OR e.to_id = w.value) AND e.type <> 'LEADS_TO'
         JOIN junction_cards k ON k.id = CASE WHEN e.from_id = w.value THEN e.to_id ELSE e.from_id END
         WHERE k.kind = 'fork' AND k.status = 'published' GROUP BY w.value`,
      )
      .bind(JSON.stringify(ids)),
  );
  return new Map(rows.map((r) => [r.id, r.n]));
}

export async function forks(
  db: DB,
  f: { authorId?: string; status?: Status; stamp?: Stamp; limit?: number; oldestFirst?: boolean },
): Promise<Card[]> {
  const rows = await all<CardRow>(
    db
      .prepare(
        `SELECT k.* FROM junction_cards k JOIN junctions j ON j.id = k.id
         WHERE k.kind = 'fork' AND (?1 IS NULL OR k.author_id = ?1) AND (?2 IS NULL OR k.status = ?2) AND (?3 IS NULL OR k.stamp = ?3)
         ORDER BY CASE WHEN ?5 THEN COALESCE(j.submitted_at, j.updated_at) END, COALESCE(k.published_at, j.updated_at) DESC, k.seq LIMIT ?4`,
      )
      .bind(f.authorId ?? null, f.status ?? null, f.stamp ?? null, f.limit ?? 50, f.oldestFirst ? 1 : 0),
  );
  return rows.map(toCard);
}

export async function cardsByIds(db: DB, ids: string[]): Promise<Card[]> {
  if (!ids.length) return [];
  return (
    await all<CardRow>(
      db
        .prepare(`SELECT * FROM junction_cards WHERE status = 'published' AND id IN (SELECT value FROM json_each(?))`)
        .bind(JSON.stringify(ids)),
    )
  ).map(toCard);
}

/** The first step of published stories: the newest, or those asked for. */
export async function openingSteps(db: DB, limit: number, passageIds?: string[]): Promise<Card[]> {
  return (
    await all<CardRow>(
      db
        .prepare(
          `SELECT k.* FROM passages p JOIN junction_cards k ON k.id = p.start_id
           WHERE p.status = 'published' AND (?2 IS NULL OR p.id IN (SELECT value FROM json_each(?2))) ORDER BY p.published_at DESC, p.seq LIMIT ?1`,
        )
        .bind(limit, passageIds ? JSON.stringify(passageIds) : null),
    )
  ).map(toCard);
}

export async function createFork(db: DB, authorId: string, parentId: string, choiceId: string | null, doc: ForkDoc): Promise<string> {
  const id = `fk_${randomId()}`;
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        `INSERT INTO junctions (id, kind, title, author_id, stamp, ai_disclosure, status, created_at, updated_at)
         VALUES (?1, 'fork', ?2, ?3, ?4, ?5, 'draft', ?6, ?6)`,
      )
      .bind(id, doc.title, authorId, doc.stamp, doc.aiDisclosure, now),
    ...forkStatements(db, id, parentId, choiceId, doc, now),
  ]);
  return id;
}

export async function saveFork(db: DB, id: string, parentId: string | null, choiceId: string | null, doc: ForkDoc): Promise<void> {
  await db.batch(forkStatements(db, id, parentId, choiceId, doc, Date.now()));
}

function forkStatements(db: DB, id: string, parentId: string | null, choiceId: string | null, doc: ForkDoc, now: number): Statement[] {
  // Follow-up choices are always given fresh IDs unless they already belong to this Fork.
  const own = doc.choices.map((c, i) => ({ ...c, id: c.id.startsWith(`${id}_`) ? c.id : `${id}_${i}${randomId(4)}` }));
  const out: Statement[] = [
    db
      .prepare(
        `UPDATE junctions SET title = ?2, body = ?3, decision = ?4, outcome = ?5, domain = ?6, stamp = ?7,
           ai_disclosure = ?8, citations = ?9, updated_at = ?10 WHERE id = ?1 AND kind = 'fork'`,
      )
      .bind(id, doc.title, doc.body, doc.decision, doc.outcome, doc.domain, doc.stamp, doc.aiDisclosure, JSON.stringify(doc.citations), now),
    db
      .prepare(`DELETE FROM choices WHERE junction_id = ?1 AND id NOT IN (SELECT value FROM json_each(?2))`)
      .bind(id, JSON.stringify(own.map((c) => c.id))),
    ...own.map((c, i) => upsertChoice(db, id, { ...c, ending: true }, i)),
    // Only edges this Fork owns are replaced; other people's Forks from it are left alone.
    db
      .prepare(
        `DELETE FROM junction_edges WHERE (from_id = ?1 AND type IN ('CONTRADICTS', 'REFERENCES')) OR (to_id = ?1 AND type = 'FORKS_INTO')`,
      )
      .bind(id),
  ];
  if (parentId) {
    out.push(
      doc.type === 'FORKS_INTO'
        ? edge(db, parentId, id, 'FORKS_INTO', choiceId, now)
        : edge(db, id, parentId, doc.type, choiceId, now),
    );
  }
  doc.links.forEach((l, i) => l.to !== parentId && out.push(edge(db, id, l.to, l.type, null, now + 1 + i)));
  return out;
}

export async function setForkStatus(db: DB, id: string, status: Status, note = ''): Promise<void> {
  await db
    .prepare(
      `UPDATE junctions SET status = ?2, review_note = ?3, updated_at = ?4,
         submitted_at = CASE WHEN ?2 = 'pending' THEN ?4 ELSE submitted_at END,
         published_at = CASE WHEN ?2 = 'published' THEN COALESCE(published_at, ?4) ELSE published_at END
       WHERE id = ?1 AND kind = 'fork'`,
    )
    .bind(id, status, note, Date.now())
    .run();
}

export const deleteFork = (db: DB, id: string) =>
  db.prepare(`DELETE FROM junctions WHERE id = ? AND kind = 'fork'`).bind(id).run();

/** References and contradictions that join two different fields, newest first. */
export async function crossings(db: DB, limit = 12): Promise<{ type: EdgeType; from: Card; to: Card }[]> {
  const rows = await all<{ type: EdgeType; a: string; b: string }>(
    db
      .prepare(
        `SELECT e.type, a.id AS a, b.id AS b FROM junction_edges e
         JOIN junction_cards a ON a.id = e.from_id JOIN junction_cards b ON b.id = e.to_id
         WHERE e.type <> 'LEADS_TO' AND a.status = 'published' AND b.status = 'published' AND a.domain <> b.domain
         ORDER BY e.created_at DESC, e.id LIMIT ?`,
      )
      .bind(limit),
  );
  const cards = new Map((await cardsByIds(db, rows.flatMap((r) => [r.a, r.b]))).map((c) => [c.id, c]));
  return rows.flatMap((r) => {
    const from = cards.get(r.a);
    const to = cards.get(r.b);
    return from && to ? [{ type: r.type, from, to }] : [];
  });
}
