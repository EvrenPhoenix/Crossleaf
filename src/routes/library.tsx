import { Hono } from 'hono';
import { readerKey } from '../auth/sessions';
import { DAY } from '../config';
import type { App } from '../context';
import { requireUser } from '../guards';
import { line, readForm } from '../lib/form';
import { cardsByIds, forks } from '../db/junctions';
import { passagesByAuthor, passagesByIds, publishedPassages } from '../db/passages';
import { ledger } from '../db/ledger';
import { clearHistory, history, pastPicks } from '../db/runs';
import { markNoticesRead, notices, savedIds, toggleSaved } from '../db/social';
import { setDigest } from '../db/users';
import { renderDigest } from '../lib/mail';
import { page } from '../views/layout';
import { LedgerView } from '../views/ledger';
import { LibraryView } from '../views/library';

export const library = new Hono<App>();

library.get('/library', async (c) => {
  const db = c.env.DB;
  const user = c.get('user');
  const reader = await readerKey(c);
  const [walks, picks, saved, written, myForks, news] = await Promise.all([
    history(db, reader),
    pastPicks(db, reader, 6),
    user ? savedIds(db, user.id) : [],
    user ? passagesByAuthor(db, user.id) : [],
    user ? forks(db, { authorId: user.id }) : [],
    user ? notices(db, user.id) : [],
  ]);
  const ids = (type: string) => saved.filter((s) => s.type === type).map((s) => s.id);
  const [passages, cards] = await Promise.all([passagesByIds(db, ids('passage')), cardsByIds(db, ids('junction'))]);
  const drafts = [
    ...written.map((p) => ({ href: `/create/passage/${p.id}`, title: p.title, status: `Passage, ${p.status}`, updatedAt: p.updatedAt })),
    ...myForks.map((f) => ({ href: `/create/fork/${f.id}`, title: f.title, status: `Fork, ${f.status}`, updatedAt: f.updatedAt })),
  ];
  return page(
    c,
    { title: 'Your Library', section: 'library', noindex: true },
    <LibraryView user={user} history={walks} picks={picks} saved={{ passages, cards }} drafts={drafts} notices={news} />,
  );
});

library.get('/ledger', async (c) =>
  page(c, { title: 'Your Instinct Profile', noindex: true }, <LedgerView ledger={await ledger(c.env.DB, await readerKey(c))} signedIn={!!c.get('user')} />),
);

library.post('/library/clear', async (c) => {
  await readForm(c, {});
  const reader = await readerKey(c);
  if (reader) await clearHistory(c.env.DB, reader);
  return c.redirect('/library', 303);
});

library.post('/library/save', requireUser, async (c) => {
  const { type, id } = await readForm(c, { type: line(20), id: line(64) });
  const db = c.env.DB;
  if ((type !== 'passage' && type !== 'junction') || !id) return c.redirect('/library', 303);
  const target = type === 'passage' ? (await passagesByIds(db, [id]))[0] : (await cardsByIds(db, [id]))[0];
  if (!target) return c.redirect('/library', 303);
  await toggleSaved(db, c.get('user')!.id, type, id);
  return c.redirect(type === 'passage' && 'slug' in target ? `/p/${target.slug}` : `/j/${id}`, 303);
});

library.post('/library/notices/read', requireUser, async (c) => {
  await readForm(c, {});
  await markNoticesRead(c.env.DB, c.get('user')!.id);
  return c.redirect('/library', 303);
});

library.post('/library/digest', requireUser, async (c) => {
  const body = await readForm(c, { digest: line(1) });
  await setDigest(c.env.DB, c.get('user')!.id, body.digest === '1');
  return c.redirect('/library#digest', 303);
});

library.get('/library/digest.txt', requireUser, async (c) => {
  const db = c.env.DB;
  const user = c.get('user')!;
  const since = Date.now() - 7 * DAY;
  const [passages, recent, walks] = await Promise.all([
    publishedPassages(db, { limit: 5 }),
    forks(db, { status: 'published', limit: 5 }),
    history(db, `u:${user.id}`),
  ]);
  const { subject, text } = renderDigest({
    site: c.get('site'),
    name: user.name,
    since,
    passages: passages.filter((p) => (p.publishedAt ?? 0) >= since),
    forks: recent.filter((f) => (f.publishedAt ?? 0) >= since),
    unfinished: walks.filter((w) => !w.completedAt).slice(0, 3),
  });
  return c.text(`Subject: ${subject}\n\n${text}\n`);
});
