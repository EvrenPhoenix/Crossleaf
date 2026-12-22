import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { SESSION_TTL, VISITOR_TTL } from '../config';
import { type DB, first } from '../db/core';
import { mergeVisitor } from '../db/runs';
import { toUser, type User } from '../db/users';
import { randomId, randomToken, sha256 } from '../lib/crypto';
import type { App } from '../context';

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

export async function readSession(c: C): Promise<User | null> {
  const token = getCookie(c, cookieName(c, SESSION));
  if (!token) return null;
  const hash = await sha256(token);
  const row = await first<Parameters<typeof toUser>[0] & { expires_at: number }>(
    c.env.DB.prepare(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`)
      .bind(hash, Date.now()),
  );
  if (!row || row.standing === 'suspended') {
    deleteCookie(c, cookieName(c, SESSION), { path: '/', secure: secure(c) });
    return null;
  }
  // Renewed once it is past halfway, so regular readers stay signed in without a write on every request.
  if (row.expires_at - Date.now() < SESSION_TTL / 2) {
    await c.env.DB.prepare(`UPDATE sessions SET expires_at = ? WHERE token_hash = ?`).bind(Date.now() + SESSION_TTL, hash).run();
    setCookie(c, cookieName(c, SESSION), token, options(c, SESSION_TTL));
  }
  return toUser(row);
}

/** Starts a session and folds in whatever this browser read anonymously. */
export async function startSession(c: C, userId: string): Promise<void> {
  const token = randomToken();
  const now = Date.now();
  await c.env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`)
    .bind(await sha256(token), userId, now, now + SESSION_TTL)
    .run();
  setCookie(c, cookieName(c, SESSION), token, options(c, SESSION_TTL));
  const visitorId = await readVisitor(c);
  if (visitorId) {
    await mergeVisitor(c.env.DB, visitorId, userId);
    deleteCookie(c, cookieName(c, VISITOR), { path: '/', secure: secure(c) });
  }
}

export async function endSession(c: C): Promise<void> {
  const token = getCookie(c, cookieName(c, SESSION));
  if (token) await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await sha256(token)).run();
  deleteCookie(c, cookieName(c, SESSION), { path: '/', secure: secure(c) });
}

export const endAllSessions = (db: DB, userId: string) => db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(userId).run();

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
