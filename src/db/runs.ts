import { LIMITS } from '../config';
import { randomId } from '../lib/crypto';
import { londonDay } from '../lib/day';
import { isOpen, type Replay, replay } from '../lib/engine';
import { ENOUGH } from '../lib/instinct';
import { all, type DB, first, json } from './core';
import type { PassageRecord } from './passages';

export interface Run {
  id: string;
  path: string[];
  rewinds: number;
  startedAt: number;
  completedAt: number | null;
}
interface RunRow {
  id: string;
  path: string;
  rewinds: number;
  started_at: number;
  completed_at: number | null;
}
const toRun = (r: RunRow): Run => ({
  id: r.id,
  path: json(r.path, []),
  rewinds: r.rewinds,
  startedAt: r.started_at,
  completedAt: r.completed_at,
});

/** The reader's most recent walk through a Passage. */
export async function latestRun(db: DB, reader: string | null, passageId: string): Promise<Run | null> {
  if (!reader) return null;
  const row = await first<RunRow>(
    db
      .prepare(`SELECT * FROM runs WHERE reader_key = ? AND passage_id = ? ORDER BY started_at DESC, updated_at DESC LIMIT 1`)
      .bind(reader, passageId),
  );
  return row && toRun(row);
}

/**
 * Records a choice at a given step. The first pick is inserted with OR IGNORE against a primary key of
 * (reader, Junction), so a Rewind, a replay or a double-click can never add to the splits. The run itself
 * is only moved on if it is still where this reader last saw it.
 */
export async function commitChoice(
  db: DB,
  reader: string,
  passage: PassageRecord,
  step: number,
  choiceId: string,
): Promise<Replay | null> {
  const run = await latestRun(db, reader, passage.id);
  const now = replay(passage.doc, run?.path ?? []);
  if (now.steps.length !== step - 1) return now; // A stale form: show where the reader really is.
  const choice = now.current?.choices.find((c) => c.id === choiceId);
  if (!now.current || !choice || !isOpen(now.state, choice) || step > LIMITS.pathSteps) return null;

  const next = replay(passage.doc, [...now.path, choiceId]);
  const time = Date.now();
  const path = JSON.stringify(next.path);
  const done = next.finished ? time : null;
  const statements = [
    run
      ? db
          .prepare(`UPDATE runs SET path = ?2, updated_at = ?3, completed_at = ?4 WHERE id = ?1 AND path = ?5`)
          .bind(run.id, path, time, done, JSON.stringify(run.path))
      : db
          .prepare(
            `INSERT INTO runs (id, reader_key, passage_id, path, started_at, updated_at, completed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)`,
          )
          .bind(`rn_${randomId()}`, reader, passage.id, path, time, done),
  ];
  // Previews of unpublished work are walked but never counted.
  if (passage.status === 'published') {
    statements.unshift(pick(db, reader, now.current.id, choiceId, time));
    if (done) statements.push(db.prepare(`INSERT OR IGNORE INTO finishes (reader_key, passage_id, day) VALUES (?, ?, ?)`).bind(reader, passage.id, londonDay(time)));
  }
  await db.batch(statements);
  return next;
}

const pick = (db: DB, reader: string, junctionId: string, choiceId: string, time: number) =>
  db
    .prepare(`INSERT OR IGNORE INTO first_picks (reader_key, junction_id, choice_id, created_at) VALUES (?, ?, ?, ?)`)
    .bind(reader, junctionId, choiceId, time);

/** A choice made on a single Junction or Fork, outside any run. */
export const commitSinglePick = (db: DB, reader: string, junctionId: string, choiceId: string) =>
  pick(db, reader, junctionId, choiceId, Date.now()).run();

/** Steps back so that `keep` choices remain. First picks are untouched. */
export async function rewind(db: DB, reader: string, passageId: string, keep: number): Promise<void> {
  const run = await latestRun(db, reader, passageId);
  if (!run || keep < 0 || keep >= run.path.length) return;
  await db
    .prepare(`UPDATE runs SET path = ?, rewinds = rewinds + 1, updated_at = ?, completed_at = NULL WHERE id = ?`)
    .bind(JSON.stringify(run.path.slice(0, keep)), Date.now(), run.id)
    .run();
}

/** Starts again from the opening. A finished walk is kept in the reader's history. */
export async function restart(db: DB, reader: string, passageId: string): Promise<void> {
  const run = await latestRun(db, reader, passageId);
  if (!run?.path.length) return;
  const now = Date.now();
  if (!run.completedAt) return rewind(db, reader, passageId, 0);
  await db
    .prepare(`INSERT INTO runs (id, reader_key, passage_id, started_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`)
    .bind(`rn_${randomId()}`, reader, passageId, now)
    .run();
}

export interface Split {
  total: number;
  byChoice: Map<string, number>;
}

export async function splits(db: DB, junctionIds: string[]): Promise<Map<string, Split>> {
  const rows = await all<{ junction_id: string; choice_id: string; n: number }>(
    db
      .prepare(`SELECT junction_id, choice_id, n FROM choice_stats WHERE junction_id IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(junctionIds)),
  );
  const out = new Map<string, Split>(junctionIds.map((id) => [id, { total: 0, byChoice: new Map() }]));
  for (const r of rows) {
    const s = out.get(r.junction_id)!;
    s.total += r.n;
    s.byChoice.set(r.choice_id, r.n);
  }
  return out;
}

export interface FirstPick {
  choice: string;
  reason: string | null;
}
/** The reader's own first pick at each of these Junctions, and what they said drove it. */
export async function firstPicks(db: DB, reader: string | null, junctionIds: string[]): Promise<Map<string, FirstPick>> {
  if (!reader || !junctionIds.length) return new Map();
  const rows = await all<{ junction_id: string; choice_id: string; reason: string | null }>(
    db
      .prepare(
        `SELECT junction_id, choice_id, reason FROM first_picks WHERE reader_key = ? AND junction_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(reader, JSON.stringify(junctionIds)),
  );
  return new Map(rows.map((r) => [r.junction_id, { choice: r.choice_id, reason: r.reason }]));
}

export interface HistoryEntry {
  passageId: string;
  slug: string;
  title: string;
  stamp: string;
  steps: number;
  updatedAt: number;
  completedAt: number | null;
}
export async function history(db: DB, reader: string | null, limit = 30): Promise<HistoryEntry[]> {
  if (!reader) return [];
  return all<HistoryEntry>(
    db
      .prepare(
        `SELECT r.passage_id AS passageId, p.slug, p.title, p.stamp, json_array_length(r.path) AS steps,
                MAX(r.updated_at) AS updatedAt, r.completed_at AS completedAt
         FROM runs r JOIN passages p ON p.id = r.passage_id
         WHERE r.reader_key = ? AND p.status = 'published' AND json_array_length(r.path) > 0
         GROUP BY r.passage_id ORDER BY updatedAt DESC LIMIT ?`,
      )
      .bind(reader, limit),
  );
}

export interface PastPick {
  junctionId: string;
  title: string;
  label: string;
  position: number;
  createdAt: number;
  same: number;
  total: number;
}
/** Choices worth looking at again: those where enough people have chosen and the reader stood with the fewest. */
export async function pastPicks(db: DB, reader: string | null, limit = 8): Promise<PastPick[]> {
  if (!reader) return [];
  return all<PastPick>(
    db
      .prepare(
        `SELECT f.junction_id AS junctionId, k.title, c.label, c.position + 1 AS position, f.created_at AS createdAt,
                s.n AS same,
                (SELECT SUM(t.n) FROM choice_stats t WHERE t.junction_id = f.junction_id) AS total
         FROM first_picks f JOIN junction_cards k ON k.id = f.junction_id JOIN choices c ON c.id = f.choice_id
         JOIN choice_stats s ON s.choice_id = f.choice_id
         WHERE f.reader_key = ? AND k.status = 'published' AND total >= ${ENOUGH} ORDER BY CAST(same AS REAL) / total, f.created_at DESC LIMIT ?`,
      )
      .bind(reader, limit),
  );
}

export const clearHistory = (db: DB, reader: string) =>
  db.batch([
    db.prepare(`DELETE FROM runs WHERE reader_key = ?`).bind(reader),
    // Deleted, not merely unlinked: a reader who starts afresh must not be counted twice.
    db.prepare(`DELETE FROM first_picks WHERE reader_key = ?`).bind(reader),
    db.prepare(`DELETE FROM finishes WHERE reader_key = ?`).bind(reader),
  ]);

/**
 * Folds an anonymous reader into an account in one atomic batch. Where both have chosen at the same
 * Junction the earlier pick wins and the later is deleted, which takes it out of the splits by trigger.
 */
export async function mergeVisitor(db: DB, visitorId: string, userId: string): Promise<void> {
  const v = `v:${visitorId}`;
  const u = `u:${userId}`;
  await db.batch([
    db
      .prepare(
        `DELETE FROM first_picks WHERE reader_key = ?2 AND EXISTS (
           SELECT 1 FROM first_picks a WHERE a.reader_key = ?1 AND a.junction_id = first_picks.junction_id
             AND a.created_at < first_picks.created_at)`,
      )
      .bind(v, u),
    db
      .prepare(`DELETE FROM first_picks WHERE reader_key = ?1 AND junction_id IN (SELECT junction_id FROM first_picks WHERE reader_key = ?2)`)
      .bind(v, u),
    db.prepare(`UPDATE first_picks SET reader_key = ?2 WHERE reader_key = ?1`).bind(v, u),
    db.prepare(`UPDATE runs SET reader_key = ?2 WHERE reader_key = ?1`).bind(v, u),
    // The same story finished or followed on both sides is one row, so anything left over is a duplicate.
    ...['finishes', 'follows'].flatMap((table) => [
      db.prepare(`UPDATE OR IGNORE ${table} SET reader_key = ?2 WHERE reader_key = ?1`).bind(v, u),
      db.prepare(`DELETE FROM ${table} WHERE reader_key = ?`).bind(v),
    ]),
    db.prepare(`DELETE FROM visitors WHERE id = ?`).bind(visitorId),
  ]);
}

type ShelfKind = 'even' | 'agreed' | 'record';
export interface ShelfItem {
  id: string;
  title: string;
  passageTitle: string;
  stamp: string;
  total: number;
  topLabel: string;
  topShare: number;
  recordLabel: string | null;
}
/** Divergence shelves: the closest calls, the near-unanimous, and where readers left the record. */
export async function shelf(db: DB, kind: ShelfKind, limit = 4): Promise<ShelfItem[]> {
  const where = {
    even: 'top.share < 0.5',
    agreed: 'top.share >= 0.6',
    record: `rec.id IS NOT NULL AND rec.id <> top.id`,
  }[kind];
  const order = { even: 'top.share ASC', agreed: 'top.share DESC', record: 'top.share DESC' }[kind];
  return all<ShelfItem>(
    db
      .prepare(
        `WITH counted AS (
           SELECT c.id, c.junction_id, c.label, c.on_record, COALESCE(s.n, 0) AS k,
                  SUM(COALESCE(s.n, 0)) OVER (PARTITION BY c.junction_id) AS total,
                  ROW_NUMBER() OVER (PARTITION BY c.junction_id ORDER BY COALESCE(s.n, 0) DESC, c.position) AS place
           FROM choices c LEFT JOIN choice_stats s ON s.choice_id = c.id
         ), top AS (SELECT *, CAST(k AS REAL) / total AS share FROM counted WHERE place = 1 AND total >= ${ENOUGH})
         SELECT k.id, k.title, COALESCE(k.passage_title, k.domain) AS passageTitle, k.stamp, top.total,
                top.label AS topLabel, top.share AS topShare, rec.label AS recordLabel
         FROM top JOIN junction_cards k ON k.id = top.junction_id
         LEFT JOIN counted rec ON rec.junction_id = top.junction_id AND rec.on_record = 1
         WHERE k.status = 'published' AND ${where} ORDER BY ${order} LIMIT ?`,
      )
      .bind(limit),
  );
}
