import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { AUTH, VISITOR_TTL } from '../config';
import { all, type DB, first } from '../db/core';
import { mergeVisitor } from '../db/runs';
import { toUser, type User } from '../db/users';
import { randomId, randomToken, sha256 } from '../lib/crypto';
import type { App } from '../context';
import { deviceName } from './device';

/**
 * Session and visitor cookies. Both are HttpOnly and SameSite=Lax, and Secure whenever the site is served
 * over HTTPS. Over HTTPS they also take the __Host- prefix, which pins them to this exact host. Only
 * SHA-256 digests of the tokens are stored.
 */
type C = Context<App>;
/** HTTPS means Secure cookies; the one exception is a developer on http://localhost. */
export function isSecure(siteOrigin: string, requestUrl: string): boolean {
  const { protocol, hostname } = new URL(requestUrl);
  if (protocol === 'https:') return true;
  return siteOrigin.startsWith('https:') && !['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}
const secure = (c: C) => isSecure(c.get('site').origin, c.req.url);
const cookieName = (c: C, base: string) => (secure(c) ? `__Host-${base}` : base);
const options = (c: C, ttl: number) =>
  ({ path: '/', httpOnly: true, sameSite: 'Lax', secure: secure(c), maxAge: Math.floor(ttl / 1000) }) as const;

const SESSION = 'cl_session';
const VISITOR = 'run_token';

interface SessionRow {
  session_id: string;
  current_hash: string;
  token_used: number;
  rotated_at: number;
  session_created: number;
  replaced_by: string | null;
  retired_at: number | null;
}
/** A session ends when it has gone unused for a month, or at three months old, whichever comes first. */
const expiry = (createdAt: number, now: number) => Math.min(now + AUTH.sessionIdle, createdAt + AUTH.sessionLife);
const setSessionCookie = (c: C, token: string, ttl: number) => setCookie(c, cookieName(c, SESSION), token, options(c, ttl));
const dropSessionCookie = (c: C) => deleteCookie(c, cookieName(c, SESSION), { path: '/', secure: secure(c) });

/**
 * Who is signed in. The token in the cookie is replaced as it is used, about every quarter of an hour, and each
 * one is good once. An old token turning up again means that two browsers hold the same cookie, so that session
 * ends for both. There are two innocent explanations, and both are allowed for: requests sent together, and a
 * reply that was lost before the browser could store the new token.
 */
export async function readSession(c: C): Promise<{ id: string; user: User } | null> {
  const token = getCookie(c, cookieName(c, SESSION));
  if (!token) return null;
  const { DB: db } = c.env;
  const now = Date.now();
  const oldest = now - AUTH.sessionLife;
  const hash = await sha256(token);
  const columns = 'u.*, s.id AS session_id, s.token_hash AS current_hash, s.token_used, s.rotated_at, s.created_at AS session_created';
  type Row = Parameters<typeof toUser>[0] & SessionRow;
  const row =
    (await first<Row>(
      db.prepare(`SELECT ${columns}, NULL AS replaced_by, NULL AS retired_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2 AND s.created_at > ?3`).bind(hash, now, oldest),
    )) ??
    (await first<Row>(
      db
        .prepare(`SELECT ${columns}, r.replaced_by, r.retired_at FROM retired_tokens r JOIN sessions s ON s.id = r.session_id JOIN users u ON u.id = s.user_id WHERE r.token_hash = ?1 AND s.expires_at > ?2 AND s.created_at > ?3`)
        .bind(hash, now, oldest),
    ));
  if (!row || row.standing === 'suspended') {
    dropSessionCookie(c);
    return null;
  }

  const id = row.session_id;
  if (row.retired_at === null) {
    if (now - row.rotated_at > AUTH.rotateAfter) await rotate(c, id, row.session_created, hash);
    else if (!row.token_used) await db.prepare(`UPDATE sessions SET token_used = 1, last_used_at = ? WHERE id = ? AND token_hash = ?`).bind(now, id, hash).run();
  } else if (now - row.retired_at > AUTH.overlap) {
    const replyLost = row.replaced_by === row.current_hash && !row.token_used && now - row.retired_at < AUTH.lostReply;
    if (!replyLost) {
      await endSession(c, id);
      return null;
    }
    await rotate(c, id, row.session_created, row.current_hash, hash);
  }
  return { id, user: toUser(row) };
}

/** Swaps the session's current token for a new one. `heldInstead` is the older token the browser still has, if any. */
async function rotate(c: C, id: string, createdAt: number, current: string, heldInstead?: string): Promise<void> {
  const db = c.env.DB;
  const now = Date.now();
  const token = randomToken();
  const next = await sha256(token);
  const expiresAt = expiry(createdAt, now);
  const [swapped] = await db.batch([
    db
      .prepare(`UPDATE sessions SET token_hash = ?1, token_used = 0, rotated_at = ?2, last_used_at = ?2, expires_at = ?3, country = ?4 WHERE id = ?5 AND token_hash = ?6`)
      .bind(next, now, expiresAt, country(c), id, current),
    db
      .prepare(`INSERT OR IGNORE INTO retired_tokens (token_hash, session_id, replaced_by, retired_at) SELECT ?1, id, token_hash, ?2 FROM sessions WHERE id = ?3 AND token_hash = ?4`)
      .bind(current, now, id, next),
    ...(heldInstead
      ? [db.prepare(`UPDATE retired_tokens SET replaced_by = ?1 WHERE token_hash = ?2 AND EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?1)`).bind(next, heldInstead)]
      : []),
  ]);
  // Nothing changes if a request sent at the same moment got there first. This one is still good.
  if (swapped!.meta.changes) setSessionCookie(c, token, expiresAt - now);
}

/** Replaces the token at once. Called whenever what a session can do has changed, such as after adding a passkey. */
export async function renewSession(c: C): Promise<void> {
  const id = c.get('sessionId');
  const row = id && (await first<{ token_hash: string; created_at: number }>(c.env.DB.prepare(`SELECT token_hash, created_at FROM sessions WHERE id = ?`).bind(id)));
  if (row) await rotate(c, id, row.created_at, row.token_hash);
}

const country = (c: C) => {
  const code = c.req.header('cf-ipcountry') ?? '';
  return /^[A-Z]{2}$/.test(code) && code !== 'XX' ? code : null;
};

/**
 * Prepares a session. The auth provider writes `insert` along with its own changes, and `open` then hands over the
 * cookie and folds in whatever this browser read anonymously.
 */
export async function newSession(c: C): Promise<{ id: string; insert: (userId: string) => D1PreparedStatement; open: (userId: string) => Promise<void> }> {
  const id = `se_${randomId()}`;
  const token = randomToken();
  const hash = await sha256(token);
  const now = Date.now();
  return {
    id,
    insert: (userId) =>
      c.env.DB.prepare(
        `INSERT INTO sessions (id, user_id, token_hash, rotated_at, device_name, country, created_at, last_used_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?4, ?4, ?7)`,
      ).bind(id, userId, hash, now, deviceName(c.req.header('user-agent')), country(c), expiry(now, now)),
    async open(userId) {
      const previous = c.get('sessionId');
      if (previous) await c.env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(previous).run();
      setSessionCookie(c, token, AUTH.sessionIdle);
      const visitorId = await readVisitor(c);
      if (visitorId) {
        await mergeVisitor(c.env.DB, visitorId, userId);
        deleteCookie(c, cookieName(c, VISITOR), { path: '/', secure: secure(c) });
      }
    },
  };
}

export async function endSession(c: C, id = c.get('sessionId')): Promise<void> {
  if (id) await c.env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(id).run();
  dropSessionCookie(c);
}

export interface ActiveSession {
  id: string;
  device: string;
  country: string | null;
  createdAt: number;
  lastUsedAt: number;
}
export const sessionsOf = (db: DB, userId: string) =>
  all<ActiveSession>(
    db
      .prepare(
        `SELECT id, device_name AS device, country, created_at AS createdAt, last_used_at AS lastUsedAt FROM sessions
         WHERE user_id = ? AND expires_at > ? ORDER BY last_used_at DESC LIMIT 50`,
      )
      .bind(userId, Date.now()),
  );
/** Ends one other session of this user's, or all of them. The one in use is left alone. */
export const endOtherSessions = (db: DB, userId: string, current: string, only: string | null = null) =>
  db.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND id <> ?2 AND (?3 IS NULL OR id = ?3)`).bind(userId, current, only).run();

async function readVisitor(c: C): Promise<string | null> {
  const token = getCookie(c, cookieName(c, VISITOR));
  if (!token) return null;
  const row = await first<{ id: string }>(c.env.DB.prepare(`SELECT id FROM visitors WHERE token_hash = ?`).bind(await sha256(token)));
  return row?.id ?? null;
}

/** Who is reading, as a key for runs and first picks. Null for somebody who has not chosen anything yet. */
export async function readerKey(c: C): Promise<string | null> {
  const user = c.get('user');
  if (user) return `u:${user.id}`;
  const visitor = await readVisitor(c);
  return visitor && `v:${visitor}`;
}

/** As readerKey, but creates the anonymous reader if needed. Called only when a choice is committed. */
export async function ensureReader(c: C): Promise<string> {
  const existing = await readerKey(c);
  if (existing) return existing;
  const token = randomToken();
  const id = randomId();
  await c.env.DB.prepare(`INSERT INTO visitors (token_hash, id, created_at) VALUES (?, ?, ?)`).bind(await sha256(token), id, Date.now()).run();
  setCookie(c, cookieName(c, VISITOR), token, options(c, VISITOR_TTL));
  return `v:${id}`;
}
