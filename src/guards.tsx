// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
import type { MiddlewareHandler } from 'hono';
import type { App, Ctx } from './context';
import { allow, ipKey } from './db/limits';
import { page } from './views/layout';
import { forbidden, Message } from './views/pages';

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

export const wantsJson = (c: Ctx) => c.req.path.startsWith('/api/') || !!c.req.header('accept')?.includes('application/json');

/** Seconds until a fixed window of this length starts again. */
export const untilNext = (window: number) => Math.ceil((window - (Date.now() % window)) / 1000);

/** Every refusal for going too fast: a 429 that says when to come back, as JSON to a script and as a page to a person. */
export function tooMany(c: Ctx, message: string, seconds: number): Response | Promise<Response> {
  c.header('retry-after', String(seconds));
  if (wantsJson(c)) return c.json({ ok: false as const, message }, 429);
  return page(
    c,
    { title: 'Please slow down', noindex: true, status: 429 },
    <Message title="Please slow down">
      <p>{message}</p>
      <p><a class="btn" href="/">Back to the front page</a></p>
    </Message>,
  );
}

const address = (c: Ctx) => c.req.header('cf-connecting-ip') ?? 'local';
/** A digest that changes daily, for counts that outlast a minute. */
export const addressKey = (c: Ctx) => ipKey(c.env.DB, address(c));

/** A per-address limit held by Cloudflare rather than in the database, so that a flood never reaches it. */
type Binding = 'RL_AUTH' | 'RL_USERNAME' | 'RL_SEARCH' | 'RL_WRITE';
export const limited = (name: Binding, when: (c: Ctx) => boolean = () => true): MiddlewareHandler<App> => async (c, next) => {
  if (when(c) && !(await c.env[name].limit({ key: address(c) })).success) return tooMany(c, 'Too many requests. Please try again in a minute.', 60);
  await next();
};

/** Takes one from an allowance kept in the database, or returns the refusal to send. */
export async function spend(c: Ctx, key: string, rate: { limit: number; window: number }, message: string): Promise<Response | null> {
  return (await allow(c.env.DB, key, rate.limit, rate.window)) ? null : tooMany(c, message, untilNext(rate.window));
}
