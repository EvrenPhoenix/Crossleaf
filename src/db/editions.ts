import { londonDay } from '../lib/day';
import { type DB, first } from './core';

export interface Edition {
  day: number;
  passageId: string;
}

/**
 * The day's story. Whichever has waited longest goes next, new ones first, and the choice is written down the first
 * time anybody asks, so publishing something cannot change today's edition or renumber an old one. It is only chosen
 * again if the story has since been taken down.
 */
export async function editionOf(db: DB, now = Date.now()): Promise<Edition | null> {
  const day = londonDay(now);
  const find = () =>
    first<Edition>(db.prepare(`SELECT e.day, e.passage_id AS passageId FROM editions e JOIN passages p ON p.id = e.passage_id WHERE e.day = ? AND p.status = 'published'`).bind(day));
  const known = await find();
  if (known) return known;
  await db
    .prepare(
      `INSERT INTO editions (day, passage_id)
       SELECT ?1, p.id FROM passages p WHERE p.status = 'published'
       ORDER BY (SELECT MAX(e.day) FROM editions e WHERE e.passage_id = p.id AND e.day < ?1), p.published_at, p.seq LIMIT 1
       ON CONFLICT (day) DO UPDATE SET passage_id = excluded.passage_id
         WHERE NOT EXISTS (SELECT 1 FROM passages q WHERE q.id = editions.passage_id AND q.status = 'published')`,
    )
    .bind(day)
    .run();
  return find();
}

/** The latest day on which this Passage was the edition, if it has been one. */
export const lastEdition = async (db: DB, passageId: string, now = Date.now()): Promise<number | null> =>
  (await first<{ day: number | null }>(db.prepare(`SELECT MAX(day) AS day FROM editions WHERE passage_id = ? AND day <= ?`).bind(passageId, londonDay(now))))?.day ?? null;
