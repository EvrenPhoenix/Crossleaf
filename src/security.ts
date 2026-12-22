import type { MiddlewareHandler } from 'hono';
import { type App, resolveSite } from './context';

/** Origins allowed to submit forms: the configured base URL and wherever the Worker is actually answering. */
export function allowedOrigins(env: { APP_BASE_URL?: string }, requestUrl: string): Set<string> {
  return new Set([resolveSite(env, requestUrl).origin, new URL(requestUrl).origin]);
}

/**
 * CSRF guard. Session cookies are SameSite=Lax already; this also requires every state-changing request to
 * prove it came from one of our own pages. A request carrying neither header is refused.
 */
export const csrfGuard: MiddlewareHandler<App> = async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('origin');
    const ok = origin ? allowedOrigins(c.env, c.req.url).has(origin) : c.req.header('sec-fetch-site') === 'same-origin';
    if (!ok) return c.text('This request did not come from a page on this site, so it was not carried out.', 403);
  }
  await next();
};

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

export const securityHeaders: MiddlewareHandler<App> = async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set('content-security-policy', CSP);
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  h.set('cross-origin-opener-policy', 'same-origin');
  if (c.req.url.startsWith('https:')) h.set('strict-transport-security', 'max-age=31536000');
  // Pages depend on the reader's cookies, so shared caches must not hold them.
  if (!h.has('cache-control')) h.set('cache-control', 'private, no-cache');
};
