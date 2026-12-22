-- Crossleaf core schema.
-- The Junction is the atomic unit. A Passage strings Junctions together with LEADS_TO edges;
-- a Fork is a free-standing Junction joined to another by a typed edge.
-- Times are Unix milliseconds. Small declarative structures (state schema, effects, citations)
-- are JSON text, validated in the application before they are written.

CREATE TABLE users (
  id           TEXT PRIMARY KEY,
  handle       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  bio          TEXT NOT NULL DEFAULT '',
  email        TEXT,
  role         TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  standing     TEXT NOT NULL DEFAULT 'new' CHECK (standing IN ('new', 'trusted', 'suspended')),
  digest       INTEGER NOT NULL DEFAULT 0,
  is_seed      INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL
);

-- Used only by the built-in AuthProvider.
CREATE TABLE credentials (
  user_id       TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  updated_at    INTEGER NOT NULL
);

-- Links a user to a subject at an external AuthProvider (such as a future Rank Zero adapter).
CREATE TABLE identities (
  provider   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_user ON identities(user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

-- An anonymous reader. Created on the first committed choice, never on a page view.
CREATE TABLE visitors (
  token_hash TEXT PRIMARY KEY,
  id         TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE passages (
  seq            INTEGER PRIMARY KEY,
  id             TEXT NOT NULL UNIQUE,
  slug           TEXT NOT NULL UNIQUE,
  author_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  standfirst     TEXT NOT NULL DEFAULT '',
  pillar         TEXT NOT NULL CHECK (pillar IN ('trades', 'turning-points')),
  domain         TEXT NOT NULL DEFAULT '',
  setting        TEXT NOT NULL DEFAULT '',
  stamp          TEXT NOT NULL CHECK (stamp IN ('DOCUMENTED', 'LIVED REPORT', 'SCENARIO')),
  ai_disclosure  TEXT NOT NULL CHECK (ai_disclosure IN ('human-written', 'human-edited with AI assistance', 'translated with AI')),
  -- Set when an AI authoring tool has been used, so the disclosure cannot be lowered again.
  ai_floor       TEXT CHECK (ai_floor IN ('human-edited with AI assistance', 'translated with AI')),
  state_schema   TEXT NOT NULL DEFAULT '[]',
  citations      TEXT NOT NULL DEFAULT '[]',
  start_id       TEXT,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'published', 'returned', 'hidden')),
  review_note    TEXT NOT NULL DEFAULT '',
  is_seed        INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  submitted_at   INTEGER,
  published_at   INTEGER
);
CREATE INDEX passages_author ON passages(author_id, updated_at);
CREATE INDEX passages_status ON passages(status, published_at);

CREATE TABLE junctions (
  seq            INTEGER PRIMARY KEY,
  id             TEXT NOT NULL UNIQUE,
  kind           TEXT NOT NULL CHECK (kind IN ('passage', 'fork')),
  passage_id     TEXT REFERENCES passages(id) ON DELETE CASCADE,
  position       INTEGER NOT NULL DEFAULT 0,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL DEFAULT '',
  -- The columns below are used by Forks only; a Passage Junction inherits them from its Passage.
  decision       TEXT NOT NULL DEFAULT '',
  outcome        TEXT NOT NULL DEFAULT '',
  author_id      TEXT REFERENCES users(id) ON DELETE CASCADE,
  domain         TEXT NOT NULL DEFAULT '',
  stamp          TEXT CHECK (stamp IN ('DOCUMENTED', 'LIVED REPORT', 'SCENARIO')),
  ai_disclosure  TEXT CHECK (ai_disclosure IN ('human-written', 'human-edited with AI assistance', 'translated with AI')),
  ai_floor       TEXT CHECK (ai_floor IN ('human-edited with AI assistance', 'translated with AI')),
  citations      TEXT NOT NULL DEFAULT '[]',
  status         TEXT CHECK (status IN ('draft', 'pending', 'published', 'returned', 'hidden')),
  review_note    TEXT NOT NULL DEFAULT '',
  is_seed        INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  submitted_at   INTEGER,
  published_at   INTEGER,
  CHECK ((kind = 'passage' AND passage_id IS NOT NULL) OR
         (kind = 'fork' AND passage_id IS NULL AND author_id IS NOT NULL AND stamp IS NOT NULL
          AND ai_disclosure IS NOT NULL AND status IS NOT NULL))
);
CREATE INDEX junctions_passage ON junctions(passage_id, position);
CREATE INDEX junctions_fork_author ON junctions(author_id, updated_at) WHERE kind = 'fork';
CREATE INDEX junctions_fork_status ON junctions(status, published_at) WHERE kind = 'fork';

CREATE TABLE choices (
  id          TEXT PRIMARY KEY,
  junction_id TEXT NOT NULL REFERENCES junctions(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  label       TEXT NOT NULL,
  outcome     TEXT NOT NULL DEFAULT '',
  next_id     TEXT,
  ending      INTEGER NOT NULL DEFAULT 0,
  -- DOCUMENTED entries mark the option that history actually took.
  on_record   INTEGER NOT NULL DEFAULT 0,
  effects     TEXT NOT NULL DEFAULT '[]',
  requires    TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX choices_junction ON choices(junction_id, position);

CREATE TABLE junction_edges (
  id         TEXT PRIMARY KEY,
  from_id    TEXT NOT NULL REFERENCES junctions(id) ON DELETE CASCADE,
  to_id      TEXT NOT NULL REFERENCES junctions(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('LEADS_TO', 'FORKS_INTO', 'CONTRADICTS', 'REFERENCES')),
  choice_id  TEXT,
  created_at INTEGER NOT NULL,
  CHECK (from_id <> to_id OR type = 'LEADS_TO'),
  UNIQUE (from_id, to_id, type, choice_id)
);
-- Both endpoints are indexed so that backlinks cost the same in either direction.
CREATE INDEX edges_from ON junction_edges(from_id, type);
CREATE INDEX edges_to ON junction_edges(to_id, type);

-- One row per reader per Junction: their first committed choice, and only that.
-- reader_key is 'u:<user id>' or, before an account exists, 'v:<visitor id>'.
CREATE TABLE first_picks (
  reader_key  TEXT NOT NULL,
  junction_id TEXT NOT NULL REFERENCES junctions(id) ON DELETE CASCADE,
  choice_id   TEXT NOT NULL REFERENCES choices(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (reader_key, junction_id)
) WITHOUT ROWID;
CREATE INDEX first_picks_choice ON first_picks(choice_id);
CREATE INDEX first_picks_junction ON first_picks(junction_id);

-- Derived by trigger from first_picks, so the two cannot drift apart.
-- seed_n holds clearly labelled illustrative figures and is never mixed into n.
CREATE TABLE choice_stats (
  choice_id   TEXT PRIMARY KEY REFERENCES choices(id) ON DELETE CASCADE,
  junction_id TEXT NOT NULL,
  n           INTEGER NOT NULL DEFAULT 0,
  seed_n      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX choice_stats_junction ON choice_stats(junction_id);

CREATE TRIGGER first_picks_insert AFTER INSERT ON first_picks BEGIN
  INSERT INTO choice_stats (choice_id, junction_id, n) VALUES (new.choice_id, new.junction_id, 1)
  ON CONFLICT (choice_id) DO UPDATE SET n = n + 1;
END;
CREATE TRIGGER first_picks_delete AFTER DELETE ON first_picks BEGIN
  UPDATE choice_stats SET n = n - 1 WHERE choice_id = old.choice_id;
END;

-- A walk through a Passage. `path` is the JSON array of choice IDs taken so far; state is replayed
-- from it, so Rewind is simply a shorter path.
CREATE TABLE runs (
  id           TEXT PRIMARY KEY,
  reader_key   TEXT NOT NULL,
  passage_id   TEXT NOT NULL REFERENCES passages(id) ON DELETE CASCADE,
  path         TEXT NOT NULL DEFAULT '[]',
  rewinds      INTEGER NOT NULL DEFAULT 0,
  started_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX runs_reader ON runs(reader_key, passage_id, started_at);
CREATE INDEX runs_started ON runs(started_at);

CREATE TABLE bookmarks (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('passage', 'junction')),
  target_id   TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, target_type, target_id)
) WITHOUT ROWID;

CREATE TABLE notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('fork', 'published', 'returned', 'hidden')),
  subject_id TEXT NOT NULL,
  message    TEXT NOT NULL,
  href       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at    INTEGER,
  UNIQUE (user_id, kind, subject_id, created_at)
);
CREATE INDEX notifications_user ON notifications(user_id, created_at);

CREATE TABLE reports (
  id          TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('passage', 'junction')),
  target_id   TEXT NOT NULL,
  reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason      TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'dismissed')),
  created_at  INTEGER NOT NULL,
  resolved_at INTEGER,
  resolution  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX reports_status ON reports(status, created_at);

CREATE TABLE moderation_log (
  id          TEXT PRIMARY KEY,
  admin_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id   TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL
);
CREATE INDEX moderation_log_time ON moderation_log(created_at);

CREATE TABLE rate_limits (
  key          TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
) WITHOUT ROWID;

-- Small operational values, such as the random salt used to pseudonymise rate-limit keys.
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE ai_cache (
  key        TEXT PRIMARY KEY,
  feature    TEXT NOT NULL,
  model      TEXT NOT NULL,
  response   TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX ai_cache_expiry ON ai_cache(expires_at);

CREATE TABLE ai_usage (
  day           TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  feature       TEXT NOT NULL,
  calls         INTEGER NOT NULL DEFAULT 0,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id, feature)
) WITHOUT ROWID;

-- One readable shape for every Junction, whichever kind it is.
CREATE VIEW junction_cards AS
SELECT j.id, j.seq, j.kind, j.title, j.body, j.position,
       j.passage_id, p.slug AS passage_slug, p.title AS passage_title, p.pillar AS pillar,
       CASE j.kind WHEN 'fork' THEN j.domain ELSE p.domain END AS domain,
       CASE j.kind WHEN 'fork' THEN j.stamp ELSE p.stamp END AS stamp,
       CASE j.kind WHEN 'fork' THEN j.ai_disclosure ELSE p.ai_disclosure END AS ai_disclosure,
       CASE j.kind WHEN 'fork' THEN j.status ELSE p.status END AS status,
       CASE j.kind WHEN 'fork' THEN j.is_seed ELSE p.is_seed END AS is_seed,
       CASE j.kind WHEN 'fork' THEN j.published_at ELSE p.published_at END AS published_at,
       CASE j.kind WHEN 'fork' THEN j.updated_at ELSE p.updated_at END AS updated_at,
       u.id AS author_id, u.handle AS author_handle, u.display_name AS author_name
FROM junctions j
LEFT JOIN passages p ON p.id = j.passage_id
JOIN users u ON u.id = CASE j.kind WHEN 'fork' THEN j.author_id ELSE p.author_id END;
