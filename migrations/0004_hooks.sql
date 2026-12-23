-- Numbered daily editions, reasons, finished stories and following a story for new Forks.

-- One story a day, written down on the day so that an edition's number always means the same story.
-- `day` counts days since 1 January 1970 by the calendar in London.
CREATE TABLE editions (
  day        INTEGER PRIMARY KEY,
  passage_id TEXT NOT NULL REFERENCES passages(id) ON DELETE CASCADE
);
CREATE INDEX editions_passage ON editions(passage_id, day);
-- The story already on show the day this arrived (23 December 2026) stays until midnight.
INSERT INTO editions (day, passage_id) SELECT 20810, id FROM passages WHERE slug = 'the-sixty-day-clock';

-- What drove a first pick: one of the tags in src/lib/instinct.ts, or 'skip'. It lives on the pick, so it is merged,
-- exported and deleted along with it.
ALTER TABLE first_picks ADD COLUMN reason TEXT;

-- What a choice says about the person making it, such as ["cautious","rules"]. Set by the author, never shown before choosing.
ALTER TABLE choices ADD COLUMN leans TEXT NOT NULL DEFAULT '[]';

-- Each day on which a reader reached the end of a Passage. Unlike a run, it survives going back.
CREATE TABLE finishes (
  reader_key TEXT NOT NULL,
  passage_id TEXT NOT NULL REFERENCES passages(id) ON DELETE CASCADE,
  day        INTEGER NOT NULL,
  PRIMARY KEY (reader_key, passage_id, day)
) WITHOUT ROWID;
INSERT OR IGNORE INTO finishes (reader_key, passage_id, day)
  SELECT reader_key, passage_id, completed_at / 86400000 FROM runs WHERE completed_at IS NOT NULL;

-- Readers who want to hear about new Forks of a Passage. A signed-out reader's request waits here until they sign in.
CREATE TABLE follows (
  reader_key TEXT NOT NULL,
  passage_id TEXT NOT NULL REFERENCES passages(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (reader_key, passage_id)
) WITHOUT ROWID;
CREATE INDEX follows_passage ON follows(passage_id);

-- The illustrative figures supplied at launch are gone: only real readers are counted. Nothing reads this column now.
UPDATE choice_stats SET seed_n = 0;
