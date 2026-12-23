import { londonDay, rhythm } from '../lib/day';
import { type Axis, type Mark, profile, type Reason } from '../lib/instinct';
import { all, type DB, first, json } from './core';

export interface Ledger {
  finished: number;
  rhythm: number;
  axes: Axis[];
}

/** What a reader has walked, worked out afresh from their own first choices each time. Nothing here is stored as a score. */
export async function ledger(db: DB, reader: string | null): Promise<Ledger> {
  if (!reader) return { finished: 0, rhythm: 0, axes: profile([]) };
  const [ends, marks] = await Promise.all([
    all<{ passage_id: string; day: number }>(db.prepare(`SELECT passage_id, day FROM finishes WHERE reader_key = ? ORDER BY day DESC LIMIT 2000`).bind(reader)),
    all<Omit<Mark, 'leans'> & { leans: string }>(
      db
        .prepare(
          `SELECT c.leans, f.reason, COALESCE(s.n, 0) AS same,
                  (SELECT COALESCE(MAX(t.n), 0) FROM choice_stats t WHERE t.junction_id = f.junction_id) AS most,
                  (SELECT COALESCE(SUM(t.n), 0) FROM choice_stats t WHERE t.junction_id = f.junction_id) AS total
           FROM first_picks f JOIN choices c ON c.id = f.choice_id LEFT JOIN choice_stats s ON s.choice_id = f.choice_id
           WHERE f.reader_key = ? ORDER BY f.created_at DESC LIMIT 2000`,
        )
        .bind(reader),
    ),
  ]);
  return {
    finished: new Set(ends.map((e) => e.passage_id)).size,
    rhythm: rhythm(new Set(ends.map((e) => e.day)), londonDay(Date.now())),
    axes: profile(marks.map((m) => ({ ...m, leans: json(m.leans, []) }))),
  };
}

export const finishedPassages = async (db: DB, reader: string | null): Promise<Set<string>> =>
  new Set(reader ? (await all<{ id: string }>(db.prepare(`SELECT DISTINCT passage_id AS id FROM finishes WHERE reader_key = ?`).bind(reader))).map((r) => r.id) : []);

/** Notes what drove a first pick. It can be said once, and only about a choice this reader really made. */
export const giveReason = (db: DB, reader: string, junctionId: string, reason: Reason | 'skip') =>
  db.prepare(`UPDATE first_picks SET reason = ?3 WHERE reader_key = ?1 AND junction_id = ?2 AND reason IS NULL`).bind(reader, junctionId, reason).run();

export interface OtherSide {
  /** The reason given most often by readers who chose differently, and by how many of those who gave one. */
  reason: string;
  n: number;
  of: number;
}
export async function otherSide(db: DB, junctionId: string, choiceId: string): Promise<OtherSide | null> {
  return first<OtherSide>(
    db
      .prepare(
        `SELECT reason, COUNT(*) AS n, SUM(COUNT(*)) OVER () AS "of" FROM first_picks
         WHERE junction_id = ? AND choice_id <> ? AND reason <> 'skip' GROUP BY reason ORDER BY n DESC, reason LIMIT 1`,
      )
      .bind(junctionId, choiceId),
  );
}

// ---------------------------------------------------------------- Following a story

export const isFollowing = async (db: DB, reader: string | null, passageId: string): Promise<boolean> =>
  !!reader && !!(await first(db.prepare(`SELECT 1 FROM follows WHERE reader_key = ? AND passage_id = ?`).bind(reader, passageId)));

export const follow = (db: DB, reader: string, passageId: string, on: boolean) =>
  (on
    ? db.prepare(`INSERT OR IGNORE INTO follows (reader_key, passage_id, created_at) VALUES (?1, ?2, unixepoch() * 1000)`)
    : db.prepare(`DELETE FROM follows WHERE reader_key = ?1 AND passage_id = ?2`)
  )
    .bind(reader, passageId)
    .run();
