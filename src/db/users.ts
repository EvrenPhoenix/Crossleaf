import { all, type DB, first } from './core';

export interface User {
  id: string;
  handle: string;
  name: string;
  bio: string;
  email: string | null;
  role: 'member' | 'admin';
  standing: 'new' | 'trusted' | 'suspended';
  digest: boolean;
  createdAt: number;
}
interface UserRow {
  id: string;
  handle: string;
  display_name: string;
  bio: string;
  email: string | null;
  role: User['role'];
  standing: User['standing'];
  digest: number;
  created_at: number;
}
export const toUser = (r: UserRow): User => ({
  id: r.id,
  handle: r.handle,
  name: r.display_name,
  bio: r.bio,
  email: r.email,
  role: r.role,
  standing: r.standing,
  digest: !!r.digest,
  createdAt: r.created_at,
});

const one = async (q: D1PreparedStatement) => {
  const row = await first<UserRow>(q);
  return row && toUser(row);
};
export const userByHandle = (db: DB, handle: string) => one(db.prepare('SELECT * FROM users WHERE handle = ?').bind(handle));

/** The rest of a new account is written in the same batch, by the auth provider. */
export const newUserRows = (db: DB, id: string, handle: string) =>
  db.prepare(`INSERT INTO users (id, handle, display_name, created_at) VALUES (?1, ?2, ?2, ?3)`).bind(id, handle, Date.now());

/** Returns false when the name is taken. A display name that simply repeated the old username follows it. */
export async function renameUser(db: DB, id: string, handle: string): Promise<boolean> {
  try {
    await db.prepare(`UPDATE users SET display_name = IIF(display_name = handle, ?2, display_name), handle = ?2 WHERE id = ?1`).bind(id, handle).run();
    return true;
  } catch (e) {
    if (String(e).includes('UNIQUE constraint failed')) return false;
    throw e;
  }
}

export const updateProfile = (db: DB, id: string, p: { name: string; bio: string; email: string | null }) =>
  db.prepare(`UPDATE users SET display_name = ?2, bio = ?3, email = ?4 WHERE id = ?1`).bind(id, p.name, p.bio, p.email).run();
export const setDigest = (db: DB, id: string, on: boolean) =>
  db.prepare(`UPDATE users SET digest = ? WHERE id = ?`).bind(on ? 1 : 0, id).run();

export const setStanding = (db: DB, id: string, standing: User['standing']) =>
  db.batch([
    db.prepare(`UPDATE users SET standing = ? WHERE id = ? AND role <> 'admin'`).bind(standing, id),
    ...(standing === 'suspended' ? [db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(id)] : []),
  ]);

/** Makes this user the first administrator. Does nothing once any administrator exists. */
export async function claimAdmin(db: DB, id: string): Promise<boolean> {
  const r = await db
    .prepare(`UPDATE users SET role = 'admin', standing = 'trusted' WHERE id = ? AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')`)
    .bind(id)
    .run();
  return r.meta.changes === 1;
}

export async function recentUsers(db: DB, q: string, limit = 40): Promise<(User & { entries: number })[]> {
  const rows = await all<UserRow & { entries: number }>(
    db
      .prepare(
        `SELECT u.*, (SELECT COUNT(*) FROM passages p WHERE p.author_id = u.id) + (SELECT COUNT(*) FROM junctions j WHERE j.author_id = u.id) AS entries
         FROM users u WHERE u.is_seed = 0 AND (?1 = '' OR instr(lower(u.handle), lower(?1))) ORDER BY u.created_at DESC LIMIT ?2`,
      )
      .bind(q, limit),
  );
  return rows.map((r) => ({ ...toUser(r), entries: r.entries }));
}

const DEPARTED = 'departed';
/**
 * Closes an account. Reading data is always erased. Published writing is either erased with it or, if the
 * author prefers, left standing under a shared 'departed author' name.
 */
export async function deleteUser(db: DB, id: string, keepWriting: boolean): Promise<void> {
  const reader = `u:${id}`;
  await db.batch([
    ...(keepWriting
      ? [
          db
            .prepare(`INSERT OR IGNORE INTO users (id, handle, display_name, standing, is_seed, created_at) VALUES (?1, 'departed-author', 'A departed author', 'suspended', 1, ?2)`)
            .bind(DEPARTED, Date.now()),
          db.prepare(`UPDATE passages SET author_id = ?2 WHERE author_id = ?1 AND status = 'published'`).bind(id, DEPARTED),
          db.prepare(`UPDATE junctions SET author_id = ?2 WHERE author_id = ?1 AND status = 'published'`).bind(id, DEPARTED),
        ]
      : []),
    db.prepare(`DELETE FROM first_picks WHERE reader_key = ?`).bind(reader),
    db.prepare(`DELETE FROM runs WHERE reader_key = ?`).bind(reader),
    db.prepare(`DELETE FROM finishes WHERE reader_key = ?`).bind(reader),
    db.prepare(`DELETE FROM follows WHERE reader_key = ?`).bind(reader),
    db.prepare(`DELETE FROM ai_usage WHERE user_id = ?`).bind(id),
    db.prepare(`DELETE FROM rate_limits WHERE key LIKE '%:' || ?`).bind(id),
    db.prepare(`DELETE FROM users WHERE id = ?`).bind(id),
  ]);
}

/** Everything held about a person other than their writing, for the personal data export. */
export async function personalData(db: DB, id: string) {
  const reader = `u:${id}`;
  const [runs, picks, bookmarks, notices, reports, ai, sessions, passkeys, keys, finishes, follows] = await db.batch([
    db
      .prepare(`SELECT p.title, p.slug, r.path, r.rewinds, r.started_at, r.updated_at, r.completed_at FROM runs r JOIN passages p ON p.id = r.passage_id WHERE r.reader_key = ? ORDER BY r.started_at`)
      .bind(reader),
    db
      .prepare(`SELECT j.id AS junction_id, j.title, c.label AS choice, f.reason, f.created_at FROM first_picks f JOIN junctions j ON j.id = f.junction_id JOIN choices c ON c.id = f.choice_id WHERE f.reader_key = ? ORDER BY f.created_at`)
      .bind(reader),
    db.prepare(`SELECT target_type, target_id, created_at FROM bookmarks WHERE user_id = ?`).bind(id),
    db.prepare(`SELECT kind, message, href, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY created_at`).bind(id),
    db.prepare(`SELECT target_type, target_id, reason, detail, status, created_at FROM reports WHERE reporter_id = ?`).bind(id),
    db.prepare(`SELECT day, feature, calls, input_tokens, output_tokens FROM ai_usage WHERE user_id = ? ORDER BY day`).bind(id),
    db.prepare(`SELECT device_name, country, created_at, last_used_at, expires_at FROM sessions WHERE user_id = ?`).bind(id),
    db.prepare(`SELECT label, device_type, backed_up, created_at, last_used_at FROM passkeys WHERE user_id = ?`).bind(id),
    db.prepare(`SELECT status, issued_at, confirmed_at, ended_at FROM recovery_keys WHERE user_id = ? ORDER BY issued_at`).bind(id),
    db.prepare(`SELECT p.title, p.slug, date(f.day * 86400, 'unixepoch') AS day FROM finishes f JOIN passages p ON p.id = f.passage_id WHERE f.reader_key = ? ORDER BY f.day`).bind(reader),
    db.prepare(`SELECT p.title, p.slug, f.created_at FROM follows f JOIN passages p ON p.id = f.passage_id WHERE f.reader_key = ? ORDER BY f.created_at`).bind(reader),
  ]);
  return {
    walks: runs!.results,
    firstChoices: picks!.results,
    saved: bookmarks!.results,
    notifications: notices!.results,
    reportsMade: reports!.results,
    aiUsage: ai!.results,
    sessions: sessions!.results,
    passkeys: passkeys!.results,
    recoveryKeys: keys!.results,
    finished: finishes!.results,
    following: follows!.results,
  };
}
