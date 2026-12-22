import { Hono } from 'hono';
import { glossary } from '../ai/features/desk';
import { aiCapability, peekFeature } from '../ai/service';
import { glossaryPrompt } from '../ai/prompts';
import { ensureReader, readerKey } from '../auth/sessions';
import { DAY, RATES } from '../config';
import type { App, Ctx } from '../context';
import { backlinks, forkCounts, forks, junctionById } from '../db/junctions';
import { allow } from '../db/limits';
import { type PassageRecord, passageById, passageBySlug, passagesByIds, publishedPassages } from '../db/passages';
import { commitChoice, commitSinglePick, firstPicks, latestRun, restart, rewind, shelf, type Split, splits } from '../db/runs';
import { isSaved } from '../db/social';
import { decodePath, diffState, encodePath, type Replay, replay, type Step } from '../lib/engine';
import { excerpt } from '../lib/text';
import { notFound } from '../views/pages';
import { page } from '../views/layout';
import { shares } from '../views/parts';
import { CoverView, DecideView, EndView, HomeView, JunctionPage, OutcomeView, type PathRow, SharedPathView } from '../views/read';

export const read = new Hono<App>();

/** Published work is open to all; anything else only to its author and to administrators. */
const canSee = (c: Ctx, status: string, authorId: string) => {
  const user = c.get('user');
  return status === 'published' || user?.id === authorId || user?.role === 'admin';
};
async function openPassage(c: Ctx, slug: string): Promise<PassageRecord | null> {
  const p = await passageBySlug(c.env.DB, slug);
  return p && canSee(c, p.status, p.author.id) ? p : null;
}
const form = async (c: Ctx) => (await c.req.parseBody()) as Record<string, string>;

const chooseAllowed = (c: Ctx, reader: string) => allow(c.env.DB, `choose:${reader}`, RATES.choose.limit, RATES.choose.window);
const tooFast = (c: Ctx) => c.text('That is a great many choices in one hour. Please come back a little later.', 429);

read.get('/', async (c) => {
  const db = c.env.DB;
  const now = Date.now();
  const all = await publishedPassages(db);
  const reader = await readerKey(c);
  // The day's Passage goes round in publication order, so everyone sees the same one and nothing is ranked.
  const summary = all.length ? all[Math.floor(now / DAY) % all.length]! : null;
  const [today, run, closest, newForks] = await Promise.all([
    summary ? passageById(db, summary.id) : null,
    summary ? latestRun(db, reader, summary.id) : null,
    shelf(db, 'even', 3),
    forks(db, { status: 'published', limit: 3 }),
  ]);
  return page(
    c,
    { section: 'read', canonical: '/' },
    <HomeView
      now={now}
      today={today}
      summary={summary}
      walk={today && replay(today.doc, run?.path ?? [])}
      others={all.filter((p) => p.id !== summary?.id).slice(0, 6)}
      shelf={closest}
      forks={newForks}
      firstTime={!reader}
    />,
  );
});

read.get('/p/:slug', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const db = c.env.DB;
  const [run, saved, linkSets] = await Promise.all([
    latestRun(db, await readerKey(c), passage.id),
    isSaved(db, c.get('user')?.id, 'passage', passage.id),
    Promise.all(passage.doc.junctions.map((j) => backlinks(db, j.id))),
  ]);
  const seen = new Set<string>();
  const links = linkSets
    .flat()
    .filter((l) => l.card.passage && l.card.passage.id !== passage.id && !seen.has(l.card.id) && seen.add(l.card.id));
  const summary = (await passagesByIds(db, [passage.id]))[0] ?? draftSummary(passage);
  return page(
    c,
    { title: passage.doc.title, description: passage.doc.standfirst, section: 'read', noindex: passage.status !== 'published' },
    <CoverView passage={passage} summary={summary} run={run} walk={replay(passage.doc, run?.path ?? [])} saved={saved} links={links} preview={passage.status !== 'published'} />,
  );
});

const draftSummary = (p: PassageRecord) => ({
  ...p.doc,
  id: p.id,
  slug: p.slug,
  status: p.status,
  isSeed: p.isSeed,
  author: p.author,
  junctions: p.doc.junctions.length,
  words: p.doc.junctions.length * 220,
  updatedAt: p.updatedAt,
  publishedAt: p.publishedAt,
  reviewNote: p.reviewNote,
});

read.get('/p/:slug/:step{[0-9]{1,2}}', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const db = c.env.DB;
  const reader = await readerKey(c);
  const run = await latestRun(db, reader, passage.id);
  const walk = replay(passage.doc, run?.path ?? []);
  const number = Number(c.req.param('step'));
  const taken = walk.steps[number - 1];
  const base = `/p/${passage.slug}`;
  if (taken) return outcome(c, passage, walk, taken, number, reader);
  if (!walk.current) return c.redirect(`${base}/end`);
  if (number !== walk.steps.length + 1) return c.redirect(walk.steps.length ? `${base}/${walk.steps.length + 1}` : number === 0 ? base : `${base}/1`);
  const [counts, notes] = await Promise.all([
    forkCounts(db, [walk.current.id]),
    peekFeature(c.env, glossary, glossaryPrompt(passage.doc.domain, walk.current)),
  ]);
  return page(
    c,
    {
      title: `${walk.current.title}, ${passage.doc.title}`,
      description: excerpt(walk.current.body),
      canonical: base,
      section: 'read',
      noindex: passage.status !== 'published',
      announce: `Step ${number}. ${walk.current.title}.`,
    },
    <DecideView passage={passage} walk={walk} junction={walk.current} forks={counts.get(walk.current.id) ?? 0} ai={aiCapability(c.env)} signedIn={!!c.get('user')} glossary={notes ?? undefined} />,
  );
});

const percentOf = (step: Pick<Step, 'junction' | 'choice'>, split: Split) =>
  shares(step.junction.choices, split)[step.junction.choices.indexOf(step.choice)] ?? 0;

function shareText(c: Ctx, junction: { id: string; title: string }, from: string, choice: { label: string }, position: number, share: number, total: number) {
  const { name, origin } = c.get('site');
  const others = total > 1 ? ` So did ${share}% of ${total.toLocaleString('en-GB')} first-time readers.` : '';
  return `I reached ‘${junction.title}’ in ${from} on ${name} and chose: ‘${choice.label}’.${others}\n${origin}/j/${junction.id}/o/${position}`;
}

async function outcome(c: Ctx, passage: PassageRecord, walk: Replay, step: Step, number: number, reader: string | null) {
  const db = c.env.DB;
  const { junction, choice } = step;
  const [stats, firsts, links] = await Promise.all([
    splits(db, [junction.id]),
    firstPicks(db, reader, [junction.id]),
    backlinks(db, junction.id),
  ]);
  const split = stats.get(junction.id)!;
  const share = percentOf(step, split);
  const position = junction.choices.indexOf(choice) + 1;
  const changes = diffState(passage.doc.state, step.before, step.after).map((x) => `${x.label} is now ${x.to}.`);
  return page(
    c,
    {
      title: `${junction.title}, ${passage.doc.title}`,
      canonical: `/p/${passage.slug}`,
      section: 'read',
      noindex: true,
      keepScroll: true,
      announce: [`You chose: ${choice.label}.`, split.total ? `${share}% of ${split.total} first-time readers did the same.` : '', ...changes].join(' '),
    },
    <OutcomeView passage={passage} walk={walk} step={step} number={number} split={split} first={firsts.get(junction.id)} links={links} share={shareText(c, junction, `‘${passage.doc.title}’`, choice, position, share, split.total)} />,
  );
}

read.post('/p/:slug/choose', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const body = await form(c);
  const step = Number(body.step);
  // The choice is checked before a visitor is created, so a malformed request leaves nothing behind.
  if (!Number.isInteger(step) || !passage.doc.junctions.some((j) => j.choices.some((x) => x.id === body.choice))) {
    return c.redirect(`/p/${passage.slug}`, 303);
  }
  const reader = await ensureReader(c);
  if (!(await chooseAllowed(c, reader))) return tooFast(c);
  const result = await commitChoice(c.env.DB, reader, passage, step, body.choice!);
  const at = result ? Math.min(step, result.steps.length + 1) : step;
  return c.redirect(`/p/${passage.slug}/${at}`, 303);
});

read.post('/p/:slug/rewind', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const keep = Number((await form(c)).keep);
  const reader = await readerKey(c);
  if (reader && Number.isInteger(keep)) await rewind(c.env.DB, reader, passage.id, keep);
  return c.redirect(`/p/${passage.slug}/${(Number.isInteger(keep) ? keep : 0) + 1}`, 303);
});

read.post('/p/:slug/restart', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const reader = await readerKey(c);
  if (reader) await restart(c.env.DB, reader, passage.id);
  return c.redirect(`/p/${passage.slug}/1`, 303);
});

export async function pathRows(db: D1Database, walk: Replay): Promise<PathRow[]> {
  const stats = await splits(db, walk.steps.map((s) => s.junction.id));
  return walk.steps.map((step, i) => {
    const split = stats.get(step.junction.id)!;
    const mine = split.byChoice.get(step.choice.id) ?? 0;
    return { step, number: i + 1, share: percentOf(step, split), total: split.total, same: mine >= Math.max(0, ...split.byChoice.values()) };
  });
}

read.get('/p/:slug/end', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const db = c.env.DB;
  const run = await latestRun(db, await readerKey(c), passage.id);
  const walk = replay(passage.doc, run?.path ?? []);
  if (!run || !walk.finished) return c.redirect(`/p/${passage.slug}${walk.steps.length ? `/${walk.steps.length + 1}` : ''}`);
  const [rows, linkSets, all] = await Promise.all([
    pathRows(db, walk),
    Promise.all(walk.steps.map((s) => backlinks(db, s.junction.id))),
    publishedPassages(db),
  ]);
  const seen = new Set<string>();
  const links = linkSets.flat().filter((l) => l.card.passage?.id !== passage.id && !seen.has(l.card.id) && seen.add(l.card.id));
  const linkedPassage = links.find((l) => l.card.passage)?.card.passage?.id;
  const here = all.findIndex((p) => p.id === passage.id);
  const next = all.find((p) => p.id === linkedPassage) ?? all.filter((p) => p.id !== passage.id)[Math.max(0, here) % Math.max(1, all.length - 1)] ?? null;
  const { name, origin } = c.get('site');
  const code = encodePath(walk);
  const apart = rows.filter((r) => !r.same).length;
  const share = `I walked ‘${passage.doc.title}’ on ${name} and parted from most readers at ${apart} of ${rows.length} Junctions.\n${origin}/p/${passage.slug}/path/${code}`;
  return page(
    c,
    { title: `Your path, ${passage.doc.title}`, section: 'read', noindex: true, announce: `The end of ${passage.doc.title}. Your path has ${rows.length} choices.` },
    <EndView passage={passage} walk={walk} rows={rows} run={run} code={code} share={share} next={next} links={links.slice(0, 8)} ai={aiCapability(c.env)} signedIn={!!c.get('user')} />,
  );
});

read.get('/p/:slug/path/:code', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  const walk = passage && decodePath(passage.doc, c.req.param('code'));
  if (!passage || !walk) return notFound(c);
  const rows = await pathRows(c.env.DB, walk);
  const apart = rows.filter((r) => !r.same).length;
  return page(
    c,
    {
      title: `One path through ${passage.doc.title}`,
      description: `This reader parted from most others at ${apart} of ${rows.length} Junctions. Walk it yourself first.`,
      canonical: `/p/${passage.slug}`,
      section: 'read',
    },
    <SharedPathView passage={passage} rows={rows} finished={walk.finished} />,
  );
});

async function junctionPage(c: Ctx, id: string, chosen: number | null) {
  const db = c.env.DB;
  const record = await junctionById(db, id);
  if (!record || !canSee(c, record.card.status, record.card.author.id)) return notFound(c);
  if (chosen && !record.choices[chosen - 1]) return notFound(c);
  const { card } = record;
  const user = c.get('user');
  const [stats, picks, links, saved, passage] = await Promise.all([
    splits(db, [id]),
    readerKey(c).then((r) => firstPicks(db, r, [id])),
    backlinks(db, id),
    isSaved(db, user?.id, 'junction', id),
    card.passage ? passageById(db, card.passage.id) : null,
  ]);
  const split = stats.get(id)!;
  const picked = picks.get(id) ?? null;
  // Somebody who has already chosen here is shown the splits straight away.
  const shown = chosen ?? (picked ? record.choices.findIndex((x) => x.id === picked) + 1 || null : null);
  const choice = shown ? record.choices[shown - 1] : undefined;
  const share = choice ? (shares(record.choices, split)[shown! - 1] ?? 0) : 0;
  const from = card.passage ? `‘${card.passage.title}’` : 'a Fork';
  return page(
    c,
    {
      title: card.title,
      description: chosen && choice ? `‘${choice.label}’: ${share}% of ${split.total} first-time readers chose this.` : excerpt(card.body),
      canonical: `/j/${id}`,
      section: 'read',
      noindex: card.status !== 'published',
      keepScroll: !!chosen,
      announce: choice ? `${choice.label}. ${share}% of ${split.total} first-time readers chose this.` : undefined,
    },
    <JunctionPage
      record={record}
      citations={record.fork?.citations ?? passage?.doc.citations ?? []}
      chosen={shown}
      picked={picked}
      split={split}
      links={links}
      saved={saved}
      share={choice && card.status === 'published' ? shareText(c, card, from, choice, shown!, share, split.total) : null}
      ai={aiCapability(c.env)}
      signedIn={!!user}
      mine={user?.id === card.author.id}
    />,
  );
}
read.get('/j/:id', (c) => junctionPage(c, c.req.param('id'), null));
read.get('/j/:id/o/:n{[1-4]}', (c) => junctionPage(c, c.req.param('id'), Number(c.req.param('n'))));

read.post('/j/:id/choose', async (c) => {
  const id = c.req.param('id');
  const record = await junctionById(c.env.DB, id);
  if (!record || !canSee(c, record.card.status, record.card.author.id)) return notFound(c);
  const { choice } = await form(c);
  const index = record.choices.findIndex((x) => x.id === choice);
  if (index < 0) return c.redirect(`/j/${id}`, 303);
  if (record.card.status === 'published') {
    const reader = await ensureReader(c);
    if (!(await chooseAllowed(c, reader))) return tooFast(c);
    await commitSinglePick(c.env.DB, reader, id, choice!);
  }
  return c.redirect(`/j/${id}/o/${index + 1}`, 303);
});
