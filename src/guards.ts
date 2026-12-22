import type { MiddlewareHandler } from 'hono';
import type { App } from './context';
import { forbidden } from './views/pages';

/** Sends signed-out readers to sign in, and brings them back to the page they wanted afterwards. */
export const requireUser: MiddlewareHandler<App> = async (c, next) => {
  if (!c.get('user')) {
    if (c.req.path.startsWith('/api/')) return c.json({ ok: false, message: 'Please sign in first.' }, 401);
    const url = new URL(c.req.url);
    const back = c.req.method === 'GET' ? url.pathname + url.search : refererPath(c.req.header('referer'), url.origin);
    return c.redirect(`/sign-in?next=${encodeURIComponent(back)}`, 303);
  }
  await next();
};

export const requireAdmin: MiddlewareHandler<App> = async (c, next) => {
  if (c.get('user')?.role !== 'admin') return forbidden(c, 'This page is for the people who look after the site.');
  await next();
};

function refererPath(referer: string | undefined, origin: string): string {
  if (!referer?.startsWith(`${origin}/`)) return '/library';
  const url = new URL(referer);
  return url.pathname + url.search;
}

/** Accepts only a path on this site, so that `next` cannot be used to send someone elsewhere. */
export const safeNext = (next: string | undefined, fallback = '/library'): string =>
  next && /^\/(?![/\\])[^\u0000-\u001f\\]*$/.test(next) ? next : fallback;
