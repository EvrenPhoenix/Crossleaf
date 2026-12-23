import { DAY } from '../config';
import { randomId } from '../lib/crypto';
import { all, type DB, first } from './core';
import type { TargetType } from './social';

export const REPORT_REASONS = {
  illegal: 'Illegal content',
  privacy: 'It names or identifies a private person',
  defamation: 'A false claim that harms someone',
  harm: 'Encourages harm',
  mislabelled: 'Wrong type of story or wrong AI label',
  other: 'Something else',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export async function createReport(
  db: DB,
  r: { type: TargetType; id: string; reporterId: string | null; reason: ReportReason; detail: string },
): Promise<void> {
  await db
    .prepare(`INSERT INTO reports (id, target_type, target_id, reporter_id, reason, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(`rp_${randomId()}`, r.type, r.id, r.reporterId, r.reason, r.detail, Date.now())
    .run();
}

export interface Report {
  id: string;
  type: TargetType;
  targetId: string;
  title: string | null;
  slug: string | null;
  reason: ReportReason;
  detail: string;
  status: string;
  createdAt: number;
}
const REPORT = `
  SELECT r.id, r.target_type AS type, r.target_id AS targetId, r.reason, r.detail, r.status, r.created_at AS createdAt,
         COALESCE(p.title, j.title) AS title, p.slug AS slug
  FROM reports r LEFT JOIN passages p ON r.target_type = 'passage' AND p.id = r.target_id
  LEFT JOIN junctions j ON r.target_type = 'junction' AND j.id = r.target_id`;
export const openReports = (db: DB) => all<Report>(db.prepare(`${REPORT} WHERE r.status = 'open' ORDER BY r.created_at LIMIT 50`));
export const reportById = (db: DB, id: string) => first<Report>(db.prepare(`${REPORT} WHERE r.id = ?`).bind(id));

export const resolveReport = (db: DB, id: string, status: 'upheld' | 'dismissed', resolution: string) =>
  db
    .prepare(`UPDATE reports SET status = ?2, resolution = ?3, resolved_at = ?4 WHERE id = ?1 AND status = 'open'`)
    .bind(id, status, resolution, Date.now())
    .run();

export const logAction = (db: DB, adminId: string, action: string, type: string, id: string, note = '') =>
  db
    .prepare(`INSERT INTO moderation_log (id, admin_id, action, target_type, target_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(`ml_${randomId()}`, adminId, action, type, id, note, Date.now())
    .run();

export interface LogEntry {
  action: string;
  type: string;
  targetId: string;
  note: string;
  createdAt: number;
  admin: string | null;
}
export const recentLog = (db: DB, limit = 30) =>
  all<LogEntry>(
    db
      .prepare(
        `SELECT l.action, l.target_type AS type, l.target_id AS targetId, l.note, l.created_at AS createdAt, u.handle AS admin
         FROM moderation_log l LEFT JOIN users u ON u.id = l.admin_id ORDER BY l.created_at DESC LIMIT ?`,
      )
      .bind(limit),
  );

export async function queueSize(db: DB): Promise<number> {
  const r = await first<{ n: number }>(
    db.prepare(
      `SELECT (SELECT COUNT(*) FROM passages WHERE status = 'pending') + (SELECT COUNT(*) FROM junctions WHERE kind = 'fork' AND status = 'pending')
            + (SELECT COUNT(*) FROM reports WHERE status = 'open') AS n`,
    ),
  );
  return r?.n ?? 0;
}

export interface Week {
  readers: number;
  started: number;
  finished: number;
  joined: number;
}
/** The whole of the site's analytics: a week's totals, counted from rows that exist anyway. */
export const lastWeek = (db: DB, now = Date.now()) =>
  first<Week>(
    db.prepare(
      `SELECT COUNT(DISTINCT reader_key) AS readers, COUNT(*) AS started, COUNT(completed_at) AS finished,
              (SELECT COUNT(*) FROM users WHERE is_seed = 0 AND created_at > ?1) AS joined
         FROM runs WHERE started_at > ?1`,
    ).bind(now - 7 * DAY),
  );
