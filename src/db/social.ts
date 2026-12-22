import { randomId } from '../lib/crypto';
import { all, type DB, first } from './core';

export type TargetType = 'passage' | 'junction';

export async function isSaved(db: DB, userId: string | undefined, type: TargetType, id: string): Promise<boolean> {
  if (!userId) return false;
  return !!(await first(db.prepare(`SELECT 1 FROM bookmarks WHERE user_id = ? AND target_type = ? AND target_id = ?`).bind(userId, type, id)));
}

export async function toggleSaved(db: DB, userId: string, type: TargetType, id: string): Promise<boolean> {
  if (await isSaved(db, userId, type, id)) {
    await db.prepare(`DELETE FROM bookmarks WHERE user_id = ? AND target_type = ? AND target_id = ?`).bind(userId, type, id).run();
    return false;
  }
  await db.prepare(`INSERT OR IGNORE INTO bookmarks (user_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?)`).bind(userId, type, id, Date.now()).run();
  return true;
}

export const savedIds = (db: DB, userId: string) =>
  all<{ type: TargetType; id: string }>(
    db.prepare(`SELECT target_type AS type, target_id AS id FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`).bind(userId),
  );

export interface Notice {
  id: string;
  kind: string;
  message: string;
  href: string;
  createdAt: number;
  readAt: number | null;
}
export const notices = (db: DB, userId: string, limit = 20) =>
  all<Notice>(
    db
      .prepare(`SELECT id, kind, message, href, created_at AS createdAt, read_at AS readAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`)
      .bind(userId, limit),
  );

export const notify = (db: DB, userId: string, kind: 'fork' | 'published' | 'returned' | 'hidden', subjectId: string, message: string, href: string) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO notifications (id, user_id, kind, subject_id, message, href, created_at)
       SELECT ?1, id, ?3, ?4, ?5, ?6, ?7 FROM users WHERE id = ?2 AND is_seed = 0`,
    )
    .bind(`nt_${randomId()}`, userId, kind, subjectId, message, href, Date.now())
    .run();

export const markNoticesRead = (db: DB, userId: string) =>
  db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`).bind(Date.now(), userId).run();
