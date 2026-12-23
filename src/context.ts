// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { readSession } from './auth/sessions';
import { DEFAULT_APP_NAME } from './config';
import type { User } from './db/users';

export interface Site {
  name: string;
  /** Scheme and host with no trailing slash: APP_BASE_URL if set, otherwise the incoming request's origin. */
  origin: string;
}
export interface Prefs {
  theme: 'auto' | 'paper' | 'ink';
  size: 's' | 'm' | 'l' | 'xl';
  face: 'serif' | 'sans';
}

export interface App {
  Bindings: Env;
  Variables: { nonce: string; site: Site; prefs: Prefs; user: User | null; sessionId: string | null };
}
export type Ctx = Context<App>;

export function resolveSite(env: { APP_BASE_URL?: string; APP_NAME?: string }, requestUrl: string): Site {
  const configured = env.APP_BASE_URL?.trim();
  let origin = new URL(requestUrl).origin;
  if (configured) {
    try {
      origin = new URL(configured).origin;
    } catch {
      console.warn('APP_BASE_URL is not a valid URL; using the request origin.');
    }
  }
  return { name: env.APP_NAME?.trim() || DEFAULT_APP_NAME, origin };
}

/** Preferences travel as 'ink.l.sans' in a plain cookie that is only set when a reader changes something. */
export const PREFS_COOKIE = 'cl_prefs';
export function parsePrefs(raw: string | undefined): Prefs {
  const [theme, size, face] = (raw ?? '').split('.');
  return {
    theme: theme === 'paper' || theme === 'ink' ? theme : 'auto',
    size: size === 's' || size === 'l' || size === 'xl' ? size : 'm',
    face: face === 'sans' ? 'sans' : 'serif',
  };
}

export const withContext: MiddlewareHandler<App> = async (c, next) => {
  c.set('site', resolveSite(c.env, c.req.url));
  c.set('prefs', parsePrefs(getCookie(c, PREFS_COOKIE)));
  c.set('user', null);
  c.set('sessionId', null);
  const session = await readSession(c);
  if (session) {
    c.set('user', session.user);
    c.set('sessionId', session.id);
  }
  await next();
};
