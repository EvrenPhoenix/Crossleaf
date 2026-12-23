// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
import type { MiddlewareHandler } from 'hono';
import type { App, Ctx } from './context';
import { type DB, first } from './db/core';
import { randomToken, safeEqual } from './lib/crypto';
import { BadRequest, TOKEN_FIELD } from './lib/form';

/**
 * CSRF tokens. Each is an HMAC of the session's ID under a key that lives in this site's own database, so it needs
 * no configuration, says nothing about the session and dies with it. Signed-out pages share one token: there is no
 * session to borrow there, and the checks on Origin and Sec-Fetch-Site in ./security.ts still apply.
 */
const TOKEN_HEADER = 'x-csrf-token';

/** The same for every request this site ever serves, so it is read once for each isolate. */
let siteKey: Promise<CryptoKey> | undefined;
const loadKey = async (db: DB): Promise<CryptoKey> => {
  await db.prepare(`INSERT OR IGNORE INTO meta (key, value) VALUES ('csrf-key', ?)`).bind(randomToken() + randomToken()).run();
  const row = await first<{ value: string }>(db.prepare(`SELECT value FROM meta WHERE key = 'csrf-key'`));
  return crypto.subtle.importKey('raw', new TextEncoder().encode(row!.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
};

export async function csrfToken(c: Ctx, sessionId = c.get('sessionId')): Promise<string> {
  siteKey ??= loadKey(c.env.DB).catch((e) => {
    siteKey = undefined;
    throw e;
  });
  const mac = await crypto.subtle.sign('HMAC', await siteKey, new TextEncoder().encode(sessionId ? `session:${sessionId}` : 'signed-out'));
  return btoa(String.fromCharCode(...new Uint8Array(mac))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

const SAFE = ['GET', 'HEAD', 'OPTIONS'];
const FORM = /^(?:application\/x-www-form-urlencoded|multipart\/form-data)\b/i;

/** Runs after the session is known. Scripts send the token as a header; plain forms carry it in a hidden field. */
export const requireToken: MiddlewareHandler<App> = async (c, next) => {
  if (!SAFE.includes(c.req.method)) {
    let sent: unknown = c.req.header(TOKEN_HEADER);
    if (!sent && FORM.test(c.req.header('content-type') ?? '')) sent = (await c.req.parseBody({ all: true }).catch(() => ({}) as Record<string, unknown>))[TOKEN_FIELD];
    if (typeof sent !== 'string' || !(await safeEqual(sent, await csrfToken(c)))) throw new BadRequest('This page was open for too long. Go back, reload it and try again. We have not changed anything.');
  }
  await next();
};

/** Puts the token into every form that posts, in one place, so that no view can forget it. */
export const withTokens = (html: string, token: string) =>
  html.replace(/<form\b[^>]*\bmethod="post"[^>]*>/g, (tag) => `${tag}<input type="hidden" name="${TOKEN_FIELD}" value="${token}"/>`);
