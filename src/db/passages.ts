import type { Pillar } from '../config';
import { randomId } from '../lib/crypto';
import type { Choice, Citation, Disclosure, Link, PassageDoc, Stamp } from '../lib/schema';
import { slugify } from '../lib/text';
import { all, type Author, type DB, first, json, type Statement, type Status } from './core';

export interface PassageRecord {
  id: string;
  slug: string;
  status: Status;
  isSeed: boolean;
  reviewNote: string;
  aiFloor: Disclosure | null;
  createdAt: number;
  updatedAt: number;
  submittedAt: number | null;
  publishedAt: number | null;
  author: Author;
  doc: PassageDoc;
}

export interface PassageSummary {
  id: string;
  slug: string;
  title: string;
  standfirst: string;
  pillar: Pillar;
  domain: string;
  setting: string;
  stamp: Stamp;
  status: Status;
  isSeed: boolean;
  junctions: number;
  words: number;
  author: Author;
  updatedAt: number;
  publishedAt: number | null;
  reviewNote: string;
}

interface PassageRow {
  id: string;
  slug: string;
  author_id: string;
  handle: string;
  display_name: string;
  title: string;
  standfirst: string;
  pillar: Pillar;
  domain: string;
  setting: string;
  stamp: Stamp;
  ai_disclosure: Disclosure;
  ai_floor: Disclosure | null;
  state_schema: string;
  citations: string;
  start_id: string | null;
  status: Status;
  review_note: string;
  is_seed: number;
  created_at: number;
  updated_at: number;
  submitted_at: number | null;
  published_at: number | null;
}
export interface ChoiceRow {
  id: string;
  junction_id: string;
  label: string;
  outcome: string;
  next_id: string | null;
  ending: number;
  on_record: number;
  effects: string;
  requires: string;
  leans: string;
}

export const toChoice = (c: ChoiceRow): Choice => ({
  id: c.id,
  label: c.label,
  outcome: c.outcome,
  next: c.next_id,
  ending: !!c.ending,
  onRecord: !!c.on_record,
  effects: json(c.effects, []),
  requires: json(c.requires, []),
  leans: json(c.leans, []),
});

async function load(db: DB, column: 'slug' | 'id', value: string): Promise<PassageRecord | null> {
  const p = `SELECT id FROM passages WHERE ${column} = ?1`;
  const [passage, junctions, choices, links] = await db.batch<unknown>([
    db
      .prepare(`SELECT p.*, u.handle, u.display_name FROM passages p JOIN users u ON u.id = p.author_id WHERE p.${column} = ?1`)
      .bind(value),
    db.prepare(`SELECT id, title, body FROM junctions WHERE passage_id = (${p}) ORDER BY position`).bind(value),
    db
      .prepare(
        `SELECT c.* FROM choices c JOIN junctions j ON j.id = c.junction_id
         WHERE j.passage_id = (${p}) ORDER BY c.position`,
      )
      .bind(value),
    db
      .prepare(
        `SELECT e.from_id, e.to_id, e.type, k.title FROM junction_edges e
         JOIN junctions j ON j.id = e.from_id JOIN junction_cards k ON k.id = e.to_id
         WHERE j.passage_id = (${p}) AND e.type IN ('REFERENCES', 'CONTRADICTS') ORDER BY e.created_at, e.id`,
      )
      .bind(value),
  ]);
  const row = passage!.results[0] as PassageRow | undefined;
  if (!row) return null;
  const choiceRows = choices!.results as ChoiceRow[];
  const linkRows = links!.results as { from_id: string; to_id: string; type: Link['type']; title: string }[];
  return {
    id: row.id,
    slug: row.slug,
    status: row.status,
    isSeed: !!row.is_seed,
    reviewNote: row.review_note,
    aiFloor: row.ai_floor,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    submittedAt: row.submitted_at,
    publishedAt: row.published_at,
    author: { id: row.author_id, handle: row.handle, name: row.display_name },
    doc: {
      title: row.title,
      standfirst: row.standfirst,
      pillar: row.pillar,
      domain: row.domain,
      setting: row.setting,
      stamp: row.stamp,
      aiDisclosure: row.ai_disclosure,
      state: json(row.state_schema, []),
      start: row.start_id,
      citations: json<Citation[]>(row.citations, []),
      junctions: (junctions!.results as { id: string; title: string; body: string }[]).map((j) => ({
        ...j,
        choices: choiceRows.filter((c) => c.junction_id === j.id).map(toChoice),
        links: linkRows.filter((l) => l.from_id === j.id).map((l) => ({ to: l.to_id, type: l.type, title: l.title })),
      })),
    },
  };
}
export const passageBySlug = (db: DB, slug: string) => load(db, 'slug', slug);
export const passageById = (db: DB, id: string) => load(db, 'id', id);

const SUMMARY = `
  SELECT p.id, p.slug, p.title, p.standfirst, p.pillar, p.domain, p.setting, p.stamp, p.status, p.is_seed,
         p.updated_at, p.published_at, p.review_note, p.author_id, u.handle, u.display_name,
         (SELECT COUNT(*) FROM junctions j WHERE j.passage_id = p.id) AS junctions,
         (SELECT COALESCE(SUM(LENGTH(j.body)), 0) FROM junctions j WHERE j.passage_id = p.id) +
         (SELECT COALESCE(SUM(LENGTH(c.label)) + SUM(LENGTH(c.outcome)) / 3, 0) FROM choices c
            JOIN junctions j ON j.id = c.junction_id WHERE j.passage_id = p.id) AS chars
  FROM passages p JOIN users u ON u.id = p.author_id`;
type SummaryRow = PassageRow & { junctions: number; chars: number };

const toSummary = (r: SummaryRow): PassageSummary => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  standfirst: r.standfirst,
  pillar: r.pillar,
  domain: r.domain,
  setting: r.setting,
  stamp: r.stamp,
  status: r.status,
  isSeed: !!r.is_seed,
  junctions: r.junctions,
  words: Math.round(r.chars / 5.9),
  author: { id: r.author_id, handle: r.handle, name: r.display_name },
  updatedAt: r.updated_at,
  publishedAt: r.published_at,
  reviewNote: r.review_note,
});

/** Reading time in minutes, allowing for time spent deciding. */
export const minutes = (s: Pick<PassageSummary, 'words' | 'junctions'>) =>
  Math.max(3, Math.round(s.words / 220 + s.junctions * 0.4));

export async function publishedPassages(
  db: DB,
  f: { stamp?: Stamp; pillar?: Pillar; authorId?: string; limit?: number; offset?: number } = {},
): Promise<PassageSummary[]> {
  const rows = await all<SummaryRow>(
    db
      .prepare(
        `${SUMMARY} WHERE p.status = 'published' AND (?1 IS NULL OR p.stamp = ?1) AND (?2 IS NULL OR p.pillar = ?2)
         AND (?3 IS NULL OR p.author_id = ?3) ORDER BY p.published_at DESC, p.seq LIMIT ?4 OFFSET ?5`,
      )
      .bind(f.stamp ?? null, f.pillar ?? null, f.authorId ?? null, f.limit ?? 60, f.offset ?? 0),
  );
  return rows.map(toSummary);
}

export async function passagesByAuthor(db: DB, authorId: string): Promise<PassageSummary[]> {
  return (await all<SummaryRow>(db.prepare(`${SUMMARY} WHERE p.author_id = ? ORDER BY p.updated_at DESC`).bind(authorId))).map(toSummary);
}

export async function passagesByStatus(db: DB, status: Status): Promise<PassageSummary[]> {
  return (
    await all<SummaryRow>(db.prepare(`${SUMMARY} WHERE p.status = ? ORDER BY p.submitted_at LIMIT 50`).bind(status))
  ).map(toSummary);
}

export async function passagesByIds(db: DB, ids: string[]): Promise<PassageSummary[]> {
  if (!ids.length) return [];
  return (
    await all<SummaryRow>(
      db
        .prepare(`${SUMMARY} WHERE p.status = 'published' AND p.id IN (SELECT value FROM json_each(?))`)
        .bind(JSON.stringify(ids)),
    )
  ).map(toSummary);
}

export async function createPassage(db: DB, authorId: string, doc: PassageDoc): Promise<string> {
  const id = `ps_${randomId()}`;
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO passages (id, slug, author_id, title, pillar, stamp, ai_disclosure, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, `${slugify(doc.title)}-${randomId(6)}`, authorId, doc.title, doc.pillar, doc.stamp, doc.aiDisclosure, now, now)
    .run();
  await savePassage(db, id, doc);
  return id;
}

/**
 * True when every step and choice ID in the document is either new or already part of this Passage.
 * IDs are proposed by the composer, so this is what stops one author writing into another's work.
 */
export async function ownsIds(db: DB, passageId: string, doc: PassageDoc): Promise<boolean> {
  const row = await first<{ n: number }>(
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM junctions WHERE id IN (SELECT value FROM json_each(?1)) AND passage_id IS NOT ?3)
              + (SELECT COUNT(*) FROM choices c JOIN junctions j ON j.id = c.junction_id
                 WHERE c.id IN (SELECT value FROM json_each(?2)) AND j.passage_id IS NOT ?3) AS n`,
      )
      .bind(
        JSON.stringify(doc.junctions.map((j) => j.id)),
        JSON.stringify(doc.junctions.flatMap((j) => j.choices.map((c) => c.id))),
        passageId,
      ),
  );
  return row?.n === 0;
}

/** Replaces the stored document in one atomic batch, keeping IDs so that Forks and splits stay attached. */
export async function savePassage(db: DB, id: string, doc: PassageDoc): Promise<void> {
  const now = Date.now();
  const junctionIds = JSON.stringify(doc.junctions.map((j) => j.id));
  const choiceIds = JSON.stringify(doc.junctions.flatMap((j) => j.choices.map((c) => c.id)));
  const mine = 'SELECT id FROM junctions WHERE passage_id = ?1';
  const batch: Statement[] = [
    db
      .prepare(
        `UPDATE passages SET title = ?2, standfirst = ?3, pillar = ?4, domain = ?5, setting = ?6, stamp = ?7,
           ai_disclosure = ?8, state_schema = ?9, citations = ?10, start_id = ?11, updated_at = ?12 WHERE id = ?1`,
      )
      .bind(
        id, doc.title, doc.standfirst, doc.pillar, doc.domain, doc.setting, doc.stamp, doc.aiDisclosure,
        JSON.stringify(doc.state), JSON.stringify(doc.citations), doc.start, now,
      ),
    db.prepare(`DELETE FROM junctions WHERE passage_id = ?1 AND id NOT IN (SELECT value FROM json_each(?2))`).bind(id, junctionIds),
    db.prepare(`DELETE FROM choices WHERE junction_id IN (${mine}) AND id NOT IN (SELECT value FROM json_each(?2))`).bind(id, choiceIds),
    db.prepare(`DELETE FROM junction_edges WHERE from_id IN (${mine}) AND type <> 'FORKS_INTO'`).bind(id),
  ];
  doc.junctions.forEach((j, position) => {
    batch.push(
      db
        .prepare(
          `INSERT INTO junctions (id, kind, passage_id, position, title, body, created_at, updated_at)
           VALUES (?1, 'passage', ?2, ?3, ?4, ?5, ?6, ?6)
           ON CONFLICT (id) DO UPDATE SET position = ?3, title = ?4, body = ?5, updated_at = ?6 WHERE passage_id = ?2`,
        )
        .bind(j.id, id, position, j.title, j.body, now),
    );
  });
  for (const j of doc.junctions) {
    j.choices.forEach((c, position) => batch.push(upsertChoice(db, j.id, c, position)));
    for (const c of j.choices) {
      if (c.next && !c.ending) batch.push(edge(db, j.id, c.next, 'LEADS_TO', c.id, now));
    }
    for (const l of j.links) batch.push(edge(db, j.id, l.to, l.type, null, now));
  }
  await db.batch(batch);
}

export const upsertChoice = (db: DB, junctionId: string, c: Partial<Choice> & Pick<Choice, 'id' | 'label' | 'outcome'>, position: number) =>
  db
    .prepare(
      `INSERT INTO choices (id, junction_id, position, label, outcome, next_id, ending, on_record, effects, requires, leans)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
       ON CONFLICT (id) DO UPDATE SET junction_id = ?2, position = ?3, label = ?4, outcome = ?5, next_id = ?6,
         ending = ?7, on_record = ?8, effects = ?9, requires = ?10, leans = ?11`,
    )
    .bind(
      c.id, junctionId, position, c.label, c.outcome, c.ending ? null : (c.next ?? null), c.ending ? 1 : 0, c.onRecord ? 1 : 0,
      JSON.stringify(c.effects ?? []), JSON.stringify(c.requires ?? []), JSON.stringify(c.leans ?? []),
    );

/** Adds an edge only if both ends exist, so a stale link is dropped instead of failing the save. */
export const edge = (db: DB, from: string, to: string, type: string, choiceId: string | null, now: number) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO junction_edges (id, from_id, to_id, type, choice_id, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE (?2 <> ?3 OR ?4 = 'LEADS_TO') AND (SELECT COUNT(*) FROM junctions WHERE id IN (?2, ?3)) = IIF(?2 = ?3, 1, 2)
         AND NOT EXISTS (SELECT 1 FROM junction_edges WHERE from_id = ?2 AND to_id = ?3 AND type = ?4 AND choice_id IS ?5)`,
    )
    .bind(`ed_${randomId()}`, from, to, type, choiceId, now);

/** A draft is often named after it is first saved. Its address follows the title until the day it is first published. */
export async function settleSlug(db: DB, p: PassageRecord): Promise<void> {
  if (p.publishedAt || p.slug.startsWith(`${slugify(p.doc.title)}-`)) return;
  await db.prepare('UPDATE passages SET slug = ?2 WHERE id = ?1').bind(p.id, `${slugify(p.doc.title)}-${randomId(6)}`).run();
}

export async function setPassageStatus(db: DB, id: string, status: Status, note = ''): Promise<void> {
  const now = Date.now();
  await db
    .prepare(
      `UPDATE passages SET status = ?2, review_note = ?3, updated_at = ?4,
         submitted_at = CASE WHEN ?2 = 'pending' THEN ?4 ELSE submitted_at END,
         published_at = CASE WHEN ?2 = 'published' THEN COALESCE(published_at, ?4) ELSE published_at END
       WHERE id = ?1`,
    )
    .bind(id, status, note, now)
    .run();
}

/** Raises the minimum AI disclosure after an authoring tool has been used, and lifts the current value to match. */
export async function raiseAiFloor(db: DB, table: 'passages' | 'junctions', id: string, floor: Disclosure): Promise<void> {
  const keep = floor === 'translated with AI' ? '' : `AND COALESCE(ai_floor, '') <> 'translated with AI'`;
  await db
    .prepare(
      `UPDATE ${table} SET ai_floor = ?2,
         ai_disclosure = CASE WHEN ai_disclosure = 'translated with AI' THEN ai_disclosure ELSE ?2 END
       WHERE id = ?1 ${keep}`,
    )
    .bind(id, floor)
    .run();
}

export const deletePassage = (db: DB, id: string) => db.prepare('DELETE FROM passages WHERE id = ?').bind(id).run();
