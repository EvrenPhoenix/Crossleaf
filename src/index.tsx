import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { AuthError } from './auth';
import { type App, withContext } from './context';
import { account } from './routes/account';
import { auth } from './routes/auth';
import { api } from './routes/api';
import { explore } from './routes/explore';
import { library } from './routes/library';
import { moderation } from './routes/moderation';
import { read } from './routes/read';
import { site } from './routes/site';
import { studio } from './routes/studio';
import { csrfGuard, securityHeaders } from './security';
import { notFound, serverError } from './views/pages';

const app = new Hono<App>();

app.use(securityHeaders);
app.use(csrfGuard);
app.use(bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.text('That is too large to save.', 413) }));
app.use(withContext);

app.route('/', read);
app.route('/', explore);
app.route('/', library);
app.route('/', studio);
app.route('/', auth);
app.route('/', account);
app.route('/', moderation);
app.route('/', site);
app.route('/', api);

app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ ok: false, message: 'Not found.' }, 404) : notFound(c)));
app.onError((e, c) => {
  if (e instanceof AuthError) return c.json({ ok: false, message: e.message }, e.status);
  // The path is logged without its query string, which could hold a search.
  console.error(JSON.stringify({ event: 'unhandled', path: c.req.path, method: c.req.method, error: e instanceof Error ? e.message : String(e) }));
  return c.req.path.startsWith('/api/') ? c.json({ ok: false, message: 'Something went wrong at our end.' }, 500) : serverError(c);
});

export default app satisfies ExportedHandler<Env>;
