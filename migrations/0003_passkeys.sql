-- Passwordless sign-in, matching Rank Zero: a username, passkeys and one single-use recovery key.
-- Replaces the password provider. The live site had no password accounts when this was written.

DROP TABLE credentials;
DROP TABLE sessions;

-- users.handle already keeps its capitals and is unique whatever the case.
ALTER TABLE users ADD COLUMN recovery_failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN recovery_locked_until INTEGER;

CREATE TABLE passkeys (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key    BLOB NOT NULL,
  counter       INTEGER NOT NULL DEFAULT 0,
  aaguid        TEXT,
  transports    TEXT NOT NULL DEFAULT '[]',
  device_type   TEXT NOT NULL CHECK (device_type IN ('singleDevice', 'multiDevice')),
  backed_up     INTEGER NOT NULL DEFAULT 0,
  label         TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  last_used_at  INTEGER
);
CREATE INDEX passkeys_user ON passkeys(user_id);

CREATE TABLE recovery_keys (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_hash     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'revoked')),
  issued_at    INTEGER NOT NULL,
  confirmed_at INTEGER,
  ended_at     INTEGER
);
CREATE INDEX recovery_keys_user ON recovery_keys(user_id);
-- One live key each. Recovery relies on this to make two simultaneous attempts impossible.
CREATE UNIQUE INDEX recovery_keys_active ON recovery_keys(user_id) WHERE status = 'active';

-- Single-use WebAuthn challenges.
CREATE TABLE auth_challenges (
  id               TEXT PRIMARY KEY,
  challenge        TEXT NOT NULL UNIQUE,
  purpose          TEXT NOT NULL CHECK (purpose IN ('register', 'login', 'reauth', 'add_passkey', 'recovery')),
  user_id          TEXT REFERENCES users(id) ON DELETE CASCADE,
  pending_username TEXT,
  recovery_key_id  TEXT,
  expires_at       INTEGER NOT NULL,
  used_at          INTEGER
);
CREATE INDEX auth_challenges_expiry ON auth_challenges(expires_at);
CREATE INDEX auth_challenges_user ON auth_challenges(user_id);

-- Proof of a fresh passkey check, good for one action of one kind.
CREATE TABLE reauth_grants (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope      TEXT NOT NULL CHECK (scope IN ('change_username', 'add_passkey', 'remove_passkey', 'regenerate_recovery_key', 'delete_account')),
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);
CREATE INDEX reauth_grants_user ON reauth_grants(user_id);
CREATE INDEX reauth_grants_expiry ON reauth_grants(expires_at);

CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  -- 0 until the browser has shown that the current token reached it.
  token_used   INTEGER NOT NULL DEFAULT 0,
  rotated_at   INTEGER NOT NULL,
  device_name  TEXT NOT NULL,
  country      TEXT,
  created_at   INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

-- Tokens that have been replaced. Seeing one again is the sign of a stolen cookie.
CREATE TABLE retired_tokens (
  token_hash  TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  replaced_by TEXT NOT NULL,
  retired_at  INTEGER NOT NULL
);
CREATE INDEX retired_tokens_session ON retired_tokens(session_id);
CREATE INDEX retired_tokens_age ON retired_tokens(retired_at);
