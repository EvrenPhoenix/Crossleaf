import { Hono } from 'hono';
import { meaning } from '../ai/features/desk';
import { searchPrompt } from '../ai/prompts';
import { aiCapability, runFeature } from '../ai/service';
import { aiAllowance } from '../ai/allowance';
import { PILLARS, type Pillar } from '../config';
import type { App } from '../context';
import { crossings, forks } from '../db/junctions';
import { publishedPassages } from '../db/passages';
import { shelf } from '../db/runs';
import { type Hit, search } from '../db/search';
import { userByHandle } from '../db/users';
import { limited } from '../guards';
import { type Stamp, STAMPS } from '../lib/schema';
import { AuthorView, ExploreView } from '../views/explore';
import { page } from '../views/layout';
import { notFound } from '../views/pages';

export const explore = new Hono<App>();

explore.get('/explore', limited('RL_SEARCH', (c) => !!c.req.query('q')), async (c) => {
  const db = c.env.DB;
  const q = (c.req.query('q') ?? '').trim().slice(0, 200);
  const stamp = STAMPS.find((s) => s === c.req.query('stamp')) as Stamp | undefined;
  const wanted = c.req.query('pillar') ?? '';
  const pillar = Object.hasOwn(PILLARS, wanted) ? (wanted as Pillar) : undefined;
  const user = c.get('user');
  let hits: Hit[] | null = null;
  let widened: string[] = [];
  let notice: string | undefined;
  if (q) {
    if (c.req.query('meaning') && user) {
      const allowed = await aiAllowance(c);
      const r = allowed.ok ? await runFeature(c.env, user.id, meaning, searchPrompt(q)) : allowed;
      if (r.ok) widened = r.result.phrases.slice(0, 8);
      else {
        // The ordinary search still runs, so this is a note on the page rather than a refusal.
        notice = r.message;
      }
    }
    hits = await search(db, q, { stamp, pillar, extra: widened });
  }
  const browse = !q;
  const [passages, even, agreed, record, across, recent] = await Promise.all([
    browse ? publishedPassages(db, { stamp, pillar }) : [],
    browse ? shelf(db, 'even') : [],
    browse ? shelf(db, 'agreed') : [],
    browse ? shelf(db, 'record') : [],
    browse ? crossings(db, 8) : [],
    browse ? forks(db, { status: 'published', stamp, limit: 12 }) : [],
  ]);
  return page(
    c,
    {
      title: q ? `‘${q}’` : 'Explore',
      description: 'Search every Passage, Junction and Fork, or browse where readers divided.',
      section: 'explore',
      canonical: '/explore',
      noindex: !!q,
    },
    <ExploreView q={q} stamp={stamp} pillar={pillar} hits={hits} widened={widened} notice={notice} passages={passages} forks={recent} shelves={{ even, agreed, record }} crossings={across} ai={aiCapability(c.env)} signedIn={!!user} />,
  );
});

explore.get('/u/:handle', async (c) => {
  const db = c.env.DB;
  const user = await userByHandle(db, c.req.param('handle'));
  if (!user) return notFound(c);
  const [passages, written, seed] = await Promise.all([
    publishedPassages(db, { authorId: user.id }),
    forks(db, { authorId: user.id, status: 'published' }),
    db.prepare('SELECT is_seed FROM users WHERE id = ?').bind(user.id).first<number>('is_seed'),
  ]);
  return page(
    c,
    { title: user.name, description: `Passages and Forks by ${user.name}.`, noindex: !passages.length && !written.length },
    <AuthorView name={user.name} handle={user.handle} bio={user.bio} isSeed={!!seed} passages={passages} forks={written} />,
  );
});
