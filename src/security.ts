// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
import type { MiddlewareHandler } from 'hono';
import { type App, resolveSite } from './context';
import { randomToken } from './lib/crypto';

/** Origins allowed to submit forms: the configured base URL and wherever the Worker is actually answering. */
function allowedOrigins(env: { APP_BASE_URL?: string }, requestUrl: string): Set<string> {
  return new Set([resolveSite(env, requestUrl).origin, new URL(requestUrl).origin]);
}
const originOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : undefined;
  } catch {
    return 'null';
  }
};

/**
 * First CSRF check, made before anything is read. Session cookies are SameSite=Lax already; this also requires every
 * state-changing request to prove it came from one of our own pages. Whatever a browser says about where a request
 * began must agree, and a request that says nothing is refused. The second check is the token in ./csrf.ts.
 */
export const sameOriginOnly: MiddlewareHandler<App> = async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('origin') ?? originOf(c.req.header('referer'));
    const site = c.req.header('sec-fetch-site');
    const ok = (origin || site) && (!origin || allowedOrigins(c.env, c.req.url).has(origin)) && (!site || site === 'same-origin');
    if (!ok) return c.text('This request did not come from a page on this site, so we did not act on it.', 403);
  }
  await next();
};

/** Only the script and stylesheet tags this Worker wrote, marked with a number used once, may load. Nothing inline can run. */
const pagePolicy = (nonce: string) =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    "font-src 'self'",
    "img-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join('; ');
const DATA_POLICY = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** Everything this site has no use for is off. Passkeys and copying are the only two features it needs. */
const PERMISSIONS = [
  ...['accelerometer', 'autoplay', 'bluetooth', 'browsing-topics', 'camera', 'display-capture', 'encrypted-media', 'fullscreen', 'geolocation', 'gyroscope', 'hid', 'idle-detection', 'local-fonts', 'magnetometer', 'microphone', 'midi', 'payment', 'picture-in-picture', 'screen-wake-lock', 'serial', 'usb', 'xr-spatial-tracking'].map((f) => `${f}=()`),
  ...['clipboard-write', 'publickey-credentials-create', 'publickey-credentials-get'].map((f) => `${f}=(self)`),
].join(', ');

/** Pages that belong to one person, whether or not anybody is signed in. */
const PRIVATE = /^\/(?:api|account|library|ledger|create|moderation|sign-in|sign-out|register|recover|report|prefs)(?:\/|$)/;

export const securityHeaders: MiddlewareHandler<App> = async (c, next) => {
  const nonce = randomToken();
  c.set('nonce', nonce);
  await next();
  const h = c.res.headers;
  h.set('content-security-policy', h.get('content-type')?.startsWith('text/html') ? pagePolicy(nonce) : DATA_POLICY);
  h.set('x-content-type-options', 'nosniff');
  h.set('x-frame-options', 'DENY');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('permissions-policy', PERMISSIONS);
  h.set('cross-origin-opener-policy', 'same-origin');
  h.set('cross-origin-resource-policy', 'same-origin');
  if (c.req.url.startsWith('https:')) h.set('strict-transport-security', 'max-age=63072000');
  // Anything private, or that hands over a cookie, is kept by nobody. Public pages still depend on the reader's
  // cookies, so shared caches must not hold those either.
  if (c.get('user') || PRIVATE.test(c.req.path) || h.has('set-cookie')) h.set('cache-control', 'no-store, private');
  else if (!h.has('cache-control')) h.set('cache-control', 'private, no-cache');
  if (c.res.status === 429 && !h.has('retry-after')) h.set('retry-after', '60');
};
