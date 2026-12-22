import { VISITOR_TTL } from '../config';
import { randomToken, sha256 } from '../lib/crypto';
import { type DB, first } from './core';

/** Fixed-window counter. Returns true while the caller is within its allowance. */
export async function allow(db: DB, key: string, limit: number, window: number): Promise<boolean> {
  const start = Math.floor(Date.now() / window) * window;
  const row = await first<{ count: number }>(
    db
      .prepare(
        `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
         ON CONFLICT (key) DO UPDATE SET count = IIF(window_start = ?2, count + 1, 1), window_start = ?2 RETURNING count`,
      )
      .bind(key, start),
  );
  return (row?.count ?? 1) <= limit;
}

/** Gives back one use, when the action it paid for did not go ahead. */
export const refund = (db: DB, key: string) =>
  db.prepare(`UPDATE rate_limits SET count = MAX(0, count - 1) WHERE key = ?`).bind(key).run();

/**
 * A keyed digest of an IP address, used only for rate limiting. The salt is random, lives in this database
 * and is replaced daily, so stored values cannot be turned back into addresses afterwards.
 */
export async function ipKey(db: DB, ip: string): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const name = `ip-salt:${day}`;
  let row = await first<{ value: string }>(db.prepare(`SELECT value FROM meta WHERE key = ?`).bind(name));
  if (!row) {
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)`).bind(name, randomToken()),
      db.prepare(`DELETE FROM meta WHERE key LIKE 'ip-salt:%' AND key < ?`).bind(name),
      db.prepare(`DELETE FROM rate_limits WHERE window_start < ?`).bind(Date.now() - 8 * 86_400_000),
      db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(Date.now()),
      db.prepare(`DELETE FROM retired_tokens WHERE retired_at < ?`).bind(Date.now() - 7 * 86_400_000),
      db.prepare(`DELETE FROM auth_challenges WHERE expires_at < ?`).bind(Date.now()),
      db.prepare(`DELETE FROM reauth_grants WHERE expires_at < ?`).bind(Date.now()),
      // The anonymous cookie has expired by now, so the walk behind it can no longer be reached by anyone.
      db.prepare(`DELETE FROM runs WHERE reader_key LIKE 'v:%' AND updated_at < ?`).bind(Date.now() - VISITOR_TTL),
      db.prepare(`DELETE FROM visitors WHERE created_at < ?`).bind(Date.now() - VISITOR_TTL),
      db.prepare(`DELETE FROM ai_cache WHERE expires_at < ?`).bind(Date.now()),
    ]);
    row = await first<{ value: string }>(db.prepare(`SELECT value FROM meta WHERE key = ?`).bind(name));
  }
  return (await sha256(`${row?.value}:${ip}`)).slice(0, 24);
}
