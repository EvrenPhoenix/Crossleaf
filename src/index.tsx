// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AuthError } from './auth';
import { type App, type Ctx, withContext } from './context';
import { requireToken } from './csrf';
import { limited, wantsJson } from './guards';
import { BadRequest } from './lib/form';
import { log } from './lib/log';
import { account } from './routes/account';
import { auth } from './routes/auth';
import { api } from './routes/api';
import { explore } from './routes/explore';
import { library } from './routes/library';
import { moderation } from './routes/moderation';
import { read } from './routes/read';
import { site } from './routes/site';
import { create } from './routes/create';
import { sameOriginOnly, securityHeaders } from './security';
import { badRequest, notFound, serverError } from './views/pages';

const app = new Hono<App>();

app.use(securityHeaders);
app.use(sameOriginOnly);
/** The composer and the Fork form send real documents. Nothing else has reason to send more than a few lines. */
const DOCUMENT = /^\/(?:api\/passages|create\/fork)(?:\/|$)/;
const cap = (maxSize: number) => bodyLimit({ maxSize, onError: (c) => c.json({ ok: false, message: 'That is too large to save.' }, 413) });
const [large, small] = [cap(256 * 1024), cap(24 * 1024)];
app.use((c, next) => (DOCUMENT.test(c.req.path) ? large : small)(c, next));
app.use(withContext);
app.use(limited('RL_WRITE', (c) => !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)));
app.use(requireToken);

app.route('/', read);
app.route('/', explore);
app.route('/', library);
app.route('/', create);
app.route('/', auth);
app.route('/', account);
app.route('/', moderation);
app.route('/', site);
app.route('/', api);

app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ ok: false, message: 'Not found.' }, 404) : notFound(c)));
app.onError((e, c) => {
  if (e instanceof AuthError) {
    if (e.status === 429) c.header('retry-after', String(e.retryAfter));
    return c.json({ ok: false, message: e.message }, e.status);
  }
  if (e instanceof BadRequest) return wantsJson(c as Ctx) ? c.json({ ok: false, message: e.message }, 400) : badRequest(c, e.message);
  // The path is logged without its query string, which could hold a search. Nobody outside sees any of this.
  log('error', 'unhandled', { path: c.req.path, method: c.req.method, error: e instanceof Error ? e.message : String(e) });
  return wantsJson(c as Ctx) ? c.json({ ok: false, message: 'Something went wrong at our end.' }, 500) : serverError(c);
});

export default app satisfies ExportedHandler<Env>;
