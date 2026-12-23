import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { aiRecipients } from '../ai/service';
import { isSecure } from '../auth/sessions';
import { type App, parsePrefs, PREFS_COOKIE } from '../context';
import { all } from '../db/core';
import { publishedPassages } from '../db/passages';
import { safeNext } from '../guards';
import { line, readForm } from '../lib/form';
import { escapeHtml } from '../lib/markdown';
import { page } from '../views/layout';
import { charterPage, Privacy, Terms } from '../views/pages';

export const site = new Hono<App>();

site.get('/charter', (c) => charterPage(c));
site.get('/privacy', (c) => page(c, { title: 'Privacy', description: 'What we store, why we store it and how to delete it.' }, <Privacy name={c.get('site').name} ai={aiRecipients(c.env)} />));
site.get('/terms', (c) => page(c, { title: 'Terms', description: 'Your writing stays yours.' }, <Terms name={c.get('site').name} />));

site.post('/prefs', async (c) => {
  const body = await readForm(c, { return: line(400), theme: line(8), size: line(4), face: line(8) });
  const p = parsePrefs([body.theme, body.size, body.face].join('.'));
  setCookie(c, PREFS_COOKIE, `${p.theme}.${p.size}.${p.face}`, {
    path: '/', maxAge: 31_536_000, sameSite: 'Lax', secure: isSecure(c.get('site').origin, c.req.url), httpOnly: true,
  });
  return c.req.header('accept')?.includes('application/json') ? c.json({ ok: true }) : c.redirect(safeNext(body.return, '/'), 303);
});

site.get('/healthz', async (c) => {
  await c.env.DB.prepare('SELECT 1').first();
  return c.json({ ok: true }, 200, { 'cache-control': 'no-store' });
});

site.get('/robots.txt', (c) =>
  c.text(
    ['User-agent: *', 'Disallow: /create/', 'Disallow: /account', 'Disallow: /library', 'Disallow: /moderation', 'Disallow: /api/', 'Disallow: /report', '', `Sitemap: ${c.get('site').origin}/sitemap.xml`, ''].join('\n'),
    200,
    { 'cache-control': 'public, max-age=3600' },
  ),
);

site.get('/sitemap.xml', async (c) => {
  const { origin } = c.get('site');
  const rows = await all<{ path: string; at: number }>(
    c.env.DB.prepare(
      `SELECT '/p/' || slug AS path, updated_at AS at FROM passages WHERE status = 'published'
       UNION ALL SELECT '/j/' || id, updated_at FROM junction_cards WHERE status = 'published' LIMIT 40000`,
    ),
  );
  const urls = [...['/', '/today', '/explore', '/create', '/charter', '/privacy', '/terms'].map((path) => ({ path, at: 0 })), ...rows];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `<url><loc>${escapeHtml(origin + u.path)}</loc>${u.at ? `<lastmod>${new Date(u.at).toISOString()}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
  return c.body(xml, 200, { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
});

site.get('/feed.xml', async (c) => {
  const { origin, name } = c.get('site');
  const passages = await publishedPassages(c.env.DB, { limit: 20 });
  const iso = (ms: number | null) => new Date(ms ?? 0).toISOString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-GB">
<title>${escapeHtml(name)}: new Passages</title><id>${origin}/</id><link href="${origin}/"/><link rel="self" href="${origin}/feed.xml"/>
<updated>${iso(passages[0]?.publishedAt ?? null)}</updated>
${passages
  .map(
    (p) =>
      `<entry><title>${escapeHtml(p.title)}</title><id>${origin}/p/${p.slug}</id><link href="${origin}/p/${p.slug}"/><published>${iso(p.publishedAt)}</published><updated>${iso(p.updatedAt)}</updated><author><name>${escapeHtml(p.author.name)}</name></author><category term="${p.stamp}"/><summary>${escapeHtml(p.standfirst)}</summary></entry>`,
  )
  .join('\n')}
</feed>\n`;
  return c.body(xml, 200, { 'content-type': 'application/atom+xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
});
