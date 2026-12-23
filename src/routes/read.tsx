import { Hono } from 'hono';
import { z } from 'zod';
import { glossary } from '../ai/features/desk';
import { aiCapability, peekFeature } from '../ai/service';
import { glossaryPrompt } from '../ai/prompts';
import { ensureReader, readerKey } from '../auth/sessions';
import { RATES } from '../config';
import type { App, Ctx } from '../context';
import { editionOf, lastEdition } from '../db/editions';
import { type Backlink, backlinks, forkCounts, junctionById } from '../db/junctions';
import { finishedPassages, follow, giveReason, isFollowing, ledger, otherSide } from '../db/ledger';
import { minutes, type PassageRecord, type PassageSummary, passageById, passageBySlug, passagesByIds, publishedPassages } from '../db/passages';
import { commitChoice, commitSinglePick, firstPicks, latestRun, restart, rewind, type Split, splits } from '../db/runs';
import { isSaved } from '../db/social';
import { spend } from '../guards';
import { editionNumber, nextMidnight } from '../lib/day';
import { decodePath, diffState, type Replay, replay, type Step } from '../lib/engine';
import { line, readForm } from '../lib/form';
import { ENOUGH, REASON_KEYS, shareCard } from '../lib/instinct';
import { log } from '../lib/log';
import type { EdgeType, JunctionDoc } from '../lib/schema';
import { countWords, excerpt, formatDate, openingLine, plural, stampText } from '../lib/text';
import { page, type PageOptions } from '../views/layout';
import { Message, notFound } from '../views/pages';
import { readersWho, shares, type Standing, standing } from '../views/parts';
import { CoverView, DecideView, type Door, EndView, JunctionPage, OutcomeView, type PathRow, SharedPathView, StarterView, TodayDoneView } from '../views/read';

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

const tooFast = (c: Ctx, reader: string) => spend(c, `choose:${reader}`, RATES.choose, 'You have made a lot of choices in one hour. Please come back later.');

/** One true line about today's edition: how readers split if enough have chosen, and otherwise how the story opens. */
async function teaser(c: Ctx): Promise<{ edition: string; line: string } | null> {
  const db = c.env.DB;
  const today = await editionOf(db);
  const passage = today && (await passageById(db, today.passageId));
  const start = passage && (passage.doc.junctions.find((j) => j.id === passage.doc.start) ?? passage.doc.junctions[0]);
  if (!start) return null;
  const stats = await splits(db, passage.doc.junctions.map((j) => j.id));
  return { edition: editionNumber(today.day), line: splitLine(passage, stats) ?? openingLine(start.body) };
}
function splitLine(passage: PassageRecord, stats: Map<string, Split>): string | null {
  const steps = passage.doc.junctions.map((j) => ({ j, split: stats.get(j.id)! })).filter((s) => s.split.total >= ENOUGH);
  const least = <T extends { share: number }>(all: T[]) => all.toSorted((a, b) => a.share - b.share)[0];
  // Which step it was is never said, so nothing is given away.
  const record = least(steps.flatMap(({ j, split }) => j.choices.filter((x) => x.onRecord).map((x) => standing(j.choices, x.id, split))));
  if (passage.doc.stamp === 'DOCUMENTED' && record && record.share < 50) return `At one step, only ${record.share}% chose what really happened (n = ${record.total})`;
  const top = least(steps.map(({ j, split }) => ({ share: Math.max(...shares(j.choices, split)), total: split.total })));
  if (!top) return null;
  return top.share < 50 ? `At one step, no choice has more than ${top.share}% of readers (n = ${top.total})` : `At the hardest step, ${100 - top.share}% went against the crowd (n = ${top.total})`;
}

/** The front page has to open whatever happens, so without the database it simply leaves the line out. */
read.get('/', async (c) => {
  const line = await teaser(c).catch((e) => {
    log('error', 'teaser', { error: e instanceof Error ? e.message : String(e) });
    return null;
  });
  return page(c, { starter: true }, <StarterView teaser={line} />);
});

/** Everyone sees the same story on the same day, and nothing is ranked. */
read.get('/today', async (c) => {
  const db = c.env.DB;
  const now = Date.now();
  const about = { title: 'Today’s Crossroads', section: 'today' as const };
  const today = await editionOf(db, now);
  const [passage, summary] = today ? await Promise.all([passageById(db, today.passageId), passagesByIds(db, [today.passageId]).then((x) => x[0])]) : [];
  if (!today || !passage || !summary) {
    return page(c, about, <Message title="Today’s Crossroads"><p>There are no stories yet. <a href="/create">Write the first one</a>.</p></Message>);
  }
  const run = await latestRun(db, await readerKey(c), passage.id);
  const walk = replay(passage.doc, run?.path ?? []);
  const date = formatDate(now);
  const edition = editionNumber(today.day);
  const options = { ...about, title: `${about.title} ${edition}: ${passage.doc.title}`, description: passage.doc.standfirst };
  if (walk.current) return decide(c, options, passage, walk, walk.current, { edition, date, minutes: minutes(summary) });
  const others = (await publishedPassages(db, { limit: 4 })).filter((p) => p.id !== passage.id).slice(0, 3);
  return page(c, options, <TodayDoneView edition={edition} date={date} until={nextMidnight(now)} passage={passage} others={others} />);
});

read.get('/p/:slug', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const db = c.env.DB;
  const reader = await readerKey(c);
  const [run, saved, linkSets] = await Promise.all([
    latestRun(db, reader, passage.id),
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
    { title: passage.doc.title, description: passage.doc.standfirst, noindex: passage.status !== 'published' },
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
  return decide(
    c,
    {
      title: `${walk.current.title || `Step ${number}`}, ${passage.doc.title}`,
      description: excerpt(walk.current.body),
      canonical: base,
      noindex: passage.status !== 'published',
      announce: walk.current.choices.length ? `Step ${number}. ${walk.current.title}.` : `The end. ${walk.current.title}.`,
    },
    passage,
    walk,
    walk.current,
  );
});

/** The step this reader has reached and has not decided yet. */
async function decide(c: Ctx, options: PageOptions, passage: PassageRecord, walk: Replay, junction: JunctionDoc, today?: { edition: string; date: string; minutes: number }) {
  const [counts, notes] = await Promise.all([
    forkCounts(c.env.DB, [junction.id]),
    peekFeature(c.env, glossary, glossaryPrompt(passage.doc.domain, junction)),
  ]);
  return page(
    c,
    options,
    <DecideView passage={passage} walk={walk} junction={junction} forks={counts.get(junction.id) ?? 0} ai={aiCapability(c.env)} signedIn={!!c.get('user')} glossary={notes ?? undefined} today={today} />,
  );
}

function shareText(c: Ctx, junction: { id: string; title: string }, from: string, choice: { label: string }, position: number, at: Standing) {
  const { name, origin } = c.get('site');
  const others = at.total > 1 ? ` So did ${readersWho(at)}.` : '';
  return `I reached ‘${junction.title}’ in ${from} on ${name} and chose: ‘${choice.label}’.${others}\n${origin}/j/${junction.id}/o/${position}`;
}

async function outcome(c: Ctx, passage: PassageRecord, walk: Replay, step: Step, number: number, reader: string | null) {
  const db = c.env.DB;
  const { junction, choice } = step;
  const [stats, firsts, links, other] = await Promise.all([
    splits(db, [junction.id]),
    firstPicks(db, reader, [junction.id]),
    backlinks(db, junction.id),
    otherSide(db, junction.id, choice.id),
  ]);
  const split = stats.get(junction.id)!;
  const at = standing(junction.choices, choice.id, split);
  const changes = diffState(passage.doc.state, step.before, step.after).map((x) => `${x.label} is now ${x.to}.`);
  return page(
    c,
    {
      title: `${junction.title}, ${passage.doc.title}`,
      canonical: `/p/${passage.slug}`,
      noindex: true,
      keepScroll: true,
      announce: [`You chose: ${choice.label}.`, ...changes, at.total ? `${readersWho(at)} chose the same.` : ''].join(' '),
    },
    <OutcomeView passage={passage} walk={walk} step={step} number={number} split={split} first={firsts.get(junction.id) ?? null} other={other} links={links} />,
  );
}

/** The one optional question after a choice. Only the tags we offer are accepted, and only for a step this reader has walked. */
read.post('/p/:slug/reason', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const { step, reason } = await readForm(c, { step: line(3), reason: z.enum([...REASON_KEYS, 'skip']) });
  const db = c.env.DB;
  const reader = await readerKey(c);
  const run = await latestRun(db, reader, passage.id);
  const taken = replay(passage.doc, run?.path ?? []).steps[Number(step) - 1];
  if (!reader || !taken) return c.redirect(`/p/${passage.slug}`, 303);
  const refused = await tooFast(c, reader);
  if (refused) return refused;
  await giveReason(db, reader, taken.junction.id, reason);
  return c.redirect(`/p/${passage.slug}/${Number(step)}`, 303);
});

/** Hearing about new Forks. Notices need an account, so a signed-out request is kept and joins the account on signing in. */
read.post('/p/:slug/follow', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (passage?.status !== 'published') return notFound(c);
  const { on } = await readForm(c, { on: z.enum(['0', '1']) });
  const reader = await ensureReader(c);
  const refused = await tooFast(c, reader);
  if (refused) return refused;
  await follow(c.env.DB, reader, passage.id, on === '1');
  const end = `/p/${passage.slug}/end`;
  return c.redirect(c.get('user') ? end : `/sign-in?next=${encodeURIComponent(end)}`, 303);
});

read.post('/p/:slug/choose', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const body = await readForm(c, { step: line(3), choice: line(64) });
  const step = Number(body.step);
  // The choice is checked before a visitor is created, so a malformed request leaves nothing behind.
  if (!Number.isInteger(step) || !passage.doc.junctions.some((j) => j.choices.some((x) => x.id === body.choice))) {
    return c.redirect(`/p/${passage.slug}`, 303);
  }
  const reader = await ensureReader(c);
  const refused = await tooFast(c, reader);
  if (refused) return refused;
  const result = await commitChoice(c.env.DB, reader, passage, step, body.choice);
  const at = result ? Math.min(step, result.steps.length + 1) : step;
  return c.redirect(`/p/${passage.slug}/${at}`, 303);
});

read.post('/p/:slug/rewind', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const keep = Number((await readForm(c, { keep: line(3) })).keep);
  const reader = await readerKey(c);
  if (reader && Number.isInteger(keep)) await rewind(c.env.DB, reader, passage.id, keep);
  return c.redirect(`/p/${passage.slug}/${(Number.isInteger(keep) ? keep : 0) + 1}`, 303);
});

read.post('/p/:slug/restart', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  await readForm(c, {});
  const reader = await readerKey(c);
  if (reader) await restart(c.env.DB, reader, passage.id);
  return c.redirect(`/p/${passage.slug}/1`, 303);
});

export async function pathRows(db: D1Database, walk: Replay): Promise<PathRow[]> {
  const stats = await splits(db, walk.steps.map((s) => s.junction.id));
  return walk.steps.map((step, i) => ({ step, number: i + 1, ...standing(step.junction.choices, step.choice.id, stats.get(step.junction.id)!) }));
}

/** How a Fork is offered: by the question it answers, never by its answer. */
const FORK_ASKS: Record<EdgeType, string> = {
  FORKS_INTO: 'Wait. What if it went another way?',
  CONTRADICTS: 'Wait. What if this story has it wrong?',
  REFERENCES: 'Where else does this happen?',
  LEADS_TO: 'Where else does this happen?',
};
function forkDoor(links: Backlink[]): Door | null {
  const order: EdgeType[] = ['FORKS_INTO', 'CONTRADICTS', 'REFERENCES'];
  const fork = links.filter((l) => l.card.kind === 'fork').toSorted((a, b) => order.indexOf(a.type) - order.indexOf(b.type))[0];
  if (!fork) return null;
  const { card } = fork;
  return { ask: FORK_ASKS[fork.type], title: card.title, href: `/j/${card.id}`, text: openingLine(card.body), note: `Walk a ${Math.max(1, Math.round(countWords(card.body) / 100))}-minute variation, ${stampText(card)}` };
}
async function storyDoor(db: D1Database, next: PassageSummary | undefined): Promise<Door | null> {
  const doc = next && (await passageById(db, next.id))?.doc;
  if (!doc) return null;
  const start = doc.junctions.find((j) => j.id === doc.start) ?? doc.junctions[0];
  return { ask: 'What would you do here?', title: next.title, href: `/p/${next.slug}`, text: openingLine(start?.body || next.standfirst), note: `Read the next story, ${minutes(next)} minutes` };
}

read.get('/p/:slug/end', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  if (!passage) return notFound(c);
  const db = c.env.DB;
  const now = Date.now();
  const reader = await readerKey(c);
  const run = await latestRun(db, reader, passage.id);
  const walk = replay(passage.doc, run?.path ?? []);
  if (!run || !walk.finished) return c.redirect(`/p/${passage.slug}${walk.steps.length ? `/${walk.steps.length + 1}` : ''}`);
  const [rows, linkSets, all, finished, mine, day, today, following] = await Promise.all([
    pathRows(db, walk),
    Promise.all(walk.steps.map((s) => backlinks(db, s.junction.id))),
    publishedPassages(db),
    finishedPassages(db, reader),
    ledger(db, reader),
    lastEdition(db, passage.id, now),
    editionOf(db, now),
    isFollowing(db, reader, passage.id),
  ]);
  const seen = new Set<string>();
  const links = linkSets.flat().filter((l) => l.card.passage?.id !== passage.id && !seen.has(l.card.id) && seen.add(l.card.id));
  // A story this reader has not finished comes first, and one that is linked from here before any other.
  const linked = new Set(links.map((l) => l.card.passage?.id));
  const rest = all.filter((p) => p.id !== passage.id).toSorted((a, b) => Number(finished.has(a.id)) - Number(finished.has(b.id)) || Number(linked.has(b.id)) - Number(linked.has(a.id)));
  const fork = forkDoor(links);
  const doors = (fork ? [fork, await storyDoor(db, rest[0])] : await Promise.all([storyDoor(db, rest[0]), storyDoor(db, rest[1])])).filter((d) => d !== null);
  const { name, origin } = c.get('site');
  const card = shareCard({
    site: name,
    edition: day === null ? null : editionNumber(day),
    title: passage.doc.title,
    leans: rows.map((r) => r.step.choice.leans),
    agreed: rows.length && rows.every((r) => r.total >= ENOUGH) ? Math.round(rows.reduce((sum, r) => sum + r.share, 0) / rows.length) : null,
    url: `${origin}/p/${passage.slug}`,
  });
  return page(
    c,
    { title: `Your result, ${passage.doc.title}`, noindex: true, announce: `The end of ${passage.doc.title}. You made ${plural(rows.length, 'choice')}.` },
    <EndView
      passage={passage}
      walk={walk}
      rows={rows}
      run={run}
      card={passage.status === 'published' ? card : null}
      until={today?.passageId === passage.id ? nextMidnight(now) : null}
      ledger={mine}
      doors={doors}
      following={following}
      links={links.slice(0, 8)}
      ai={aiCapability(c.env)}
      signedIn={!!c.get('user')}
    />,
  );
});

/** Links shared before results had a card of their own still open. */
read.get('/p/:slug/path/:code', async (c) => {
  const passage = await openPassage(c, c.req.param('slug'));
  const walk = passage && decodePath(passage.doc, c.req.param('code'));
  if (!passage || !walk) return notFound(c);
  const rows = await pathRows(c.env.DB, walk);
  return page(
    c,
    {
      title: `One path through ${passage.doc.title}`,
      description: `Another reader’s ${plural(rows.length, 'choice')}. Read it yourself first.`,
      canonical: `/p/${passage.slug}`,
    },
    <SharedPathView passage={passage} rows={rows} />,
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
  const picked = picks.get(id)?.choice ?? null;
  // Somebody who has already chosen here is shown the splits straight away.
  const shown = chosen ?? (picked ? record.choices.findIndex((x) => x.id === picked) + 1 || null : null);
  const choice = shown ? record.choices[shown - 1] : undefined;
  const at = choice && standing(record.choices, choice.id, split);
  const from = card.passage ? `‘${card.passage.title}’` : 'a Fork';
  return page(
    c,
    {
      title: card.title,
      description: chosen && choice ? `‘${choice.label}’${at?.total ? `: chosen by ${readersWho(at)}` : ''}.` : excerpt(card.body),
      canonical: `/j/${id}`,
      noindex: card.status !== 'published',
      keepScroll: !!chosen,
      announce: choice && at ? `${choice.label}. ${at.total ? `Chosen by ${readersWho(at)}.` : ''}` : undefined,
    },
    <JunctionPage
      record={record}
      citations={record.fork?.citations ?? passage?.doc.citations ?? []}
      chosen={shown}
      picked={picked}
      split={split}
      links={links}
      saved={saved}
      share={at && card.status === 'published' ? shareText(c, card, from, choice, shown!, at) : null}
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
  const { choice } = await readForm(c, { choice: line(64) });
  const index = record.choices.findIndex((x) => x.id === choice);
  if (index < 0) return c.redirect(`/j/${id}`, 303);
  if (record.card.status === 'published') {
    const reader = await ensureReader(c);
    const refused = await tooFast(c, reader);
    if (refused) return refused;
    await commitSinglePick(c.env.DB, reader, id, choice);
  }
  return c.redirect(`/j/${id}/o/${index + 1}`, 303);
});
