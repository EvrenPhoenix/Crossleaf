import { Hono } from 'hono';
import { z } from 'zod';
import { aiCapability } from '../ai/service';
import { DAY, RATES } from '../config';
import type { App, Ctx } from '../context';
import { type Card, cardsByIds, createFork, deleteFork, forkDoc, forks, junctionById, type JunctionRecord, openingSteps, saveFork, setForkStatus } from '../db/junctions';
import { allow, refund } from '../db/limits';
import { createPassage, deletePassage, type PassageRecord, passageById, passagesByAuthor, setPassageStatus } from '../db/passages';
import type { User } from '../db/users';
import { search } from '../db/search';
import { limited, requireUser, spend, untilNext } from '../guards';
import { randomId } from '../lib/crypto';
import { envelope, forkToMarkdown, passageMeta, passageToMarkdown } from '../lib/export';
import { line, readForm } from '../lib/form';
import { autoTitle } from '../lib/naming';
import { DISCLOSURES, FORK_TYPES, type ForkDoc, forkDocSchema, type PassageDoc, STAMPS } from '../lib/schema';
import { hasErrors, type Issue, validateFork } from '../lib/validator';
import { page } from '../views/layout';
import { notFound } from '../views/pages';
import { ComposerView, ForkForm, CreateDoor, type Target, type Work } from '../views/create';

export const create = new Hono<App>();

/** These pages used to live at /studio. Old links and bookmarks still arrive. */
create.get('/studio/:rest{.*}?', (c) => {
  const url = new URL(c.req.url);
  return c.redirect(`/create${url.pathname.slice('/studio'.length)}${url.search}`, 301);
});

/** Everything this author has begun, newest first. */
async function workOf(c: Ctx): Promise<Work[]> {
  const user = c.get('user');
  if (!user) return [];
  const [passages, mine] = await Promise.all([passagesByAuthor(c.env.DB, user.id), forks(c.env.DB, { authorId: user.id })]);
  return [
    ...passages.map((x) => ({ href: `/create/passage/${x.id}`, title: x.title, kind: 'Passage' as const, status: x.status, updatedAt: x.updatedAt })),
    ...mine.map((x) => ({ href: `/create/fork/${x.id}`, title: x.title, kind: 'Fork' as const, status: x.status, updatedAt: x.updatedAt })),
  ].toSorted((a, b) => b.updatedAt - a.updatedAt);
}

const ABOUT = { section: 'create', description: 'Write a short story with choices, or add your own version to a story on this site.' } as const;

/** A blank Passage is ready to type into at once. Nothing is stored until the author has written something. */
create.get('/create', async (c) => {
  if (!c.get('user')) return page(c, { title: 'Create', ...ABOUT }, <CreateDoor mode="passage" />);
  return page(c, { title: 'Write a Passage', ...ABOUT, script: 'composer' }, <ComposerView passage={null} doc={starterPassage('')} ai={aiCapability(c.env)} work={await workOf(c)} />);
});
// The Fork page explains itself to visitors, unless they came from a story and so already know what they want.
create.use('/create/*', (c, next) => {
  const door = c.req.method === 'GET' && c.req.path === '/create/fork' && !c.get('user') && !c.req.query('from');
  return door ? next() : requireUser(c, next);
});

const WEEK = 7 * DAY;
/** Takes one from the author's weekly allowance. Returns the reason, and how long to wait, when there is none left. */
export async function spendSubmission(db: D1Database, user: User, kind: 'fork' | 'passage'): Promise<{ message: string; retryAfter: number } | null> {
  if (user.role === 'admin') return null;
  const limits = kind === 'fork' ? RATES.forksPerWeek : RATES.passagesPerWeek;
  const limit = user.standing === 'trusted' ? limits.trusted : limits.new;
  const key = `submit-${kind}:${user.id}`;
  if (await allow(db, key, limit, WEEK)) return null;
  await refund(db, key);
  const message = `You can submit ${limit} ${kind === 'fork' ? (limit === 1 ? 'Fork' : 'Forks') : limit === 1 ? 'Passage' : 'Passages'} a week for now. Your draft is saved, so you can send it when the week turns over.`;
  return { message, retryAfter: untilNext(WEEK) };
}

// ---------------------------------------------------------------- Forks

const blank = (): ForkDoc => ({
  title: '', body: '', decision: '', outcome: '', domain: '', type: 'FORKS_INTO', stamp: 'LIVED REPORT', aiDisclosure: 'human-written', citations: [], choices: [], links: [],
});

/** The numbered fields, such as `cite-title-0`. They are read by name, so their types are left out of the form's. */
const slots = <T extends z.ZodType>(n: number, fields: Record<string, T>) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => Object.entries(fields).map(([name, type]) => [`${name}-${i}`, type])).flat()) as object;
/** Every field the Fork form can send. The lengths are the form's own. */
const FORK_FORM = {
  from: line(64),
  choice: line(2),
  intent: z.enum(['save', 'preview', 'submit']),
  title: line(120),
  body: line(4000),
  decision: line(1200),
  outcome: line(1600),
  domain: line(60),
  type: z.enum(FORK_TYPES).default('FORKS_INTO'),
  stamp: z.enum(STAMPS).default('LIVED REPORT'),
  disclosure: z.enum(DISCLOSURES).default('human-written'),
  link: line(300),
  ...slots(3, { 'cite-title': line(240), 'cite-publisher': line(120), 'cite-url': line(500), 'cite-date': line(40) }),
  ...slots(2, { 'choice-id': line(64), 'choice-label': line(220), 'choice-outcome': line(1600) }),
};
type ForkForm = Awaited<ReturnType<typeof readForkForm>>;
const readForkForm = (c: Ctx) => readForm(c, FORK_FORM);

function forkFromForm(body: ForkForm, floor: string | null): { doc: ForkDoc; issues: Issue[] } {
  const s = (k: string) => String((body as Record<string, unknown>)[k] ?? '').trim();
  const link = /\/j\/([a-z0-9_-]{1,64})/i.exec(s('link'))?.[1];
  const least = floor ? DISCLOSURES.indexOf(floor as (typeof DISCLOSURES)[number]) : 0;
  const draft: ForkDoc = {
    title: s('title') || autoTitle(s('body')),
    body: s('body'),
    decision: s('decision'),
    outcome: s('outcome'),
    domain: s('domain'),
    type: body.type,
    stamp: body.stamp,
    aiDisclosure: DISCLOSURES[Math.max(DISCLOSURES.indexOf(body.disclosure), least)]!,
    citations: [0, 1, 2]
      .map((i) => ({ title: s(`cite-title-${i}`), publisher: s(`cite-publisher-${i}`), url: s(`cite-url-${i}`), date: s(`cite-date-${i}`) }))
      .filter((c) => c.title || c.url),
    choices: [0, 1]
      .map((i) => ({ id: s(`choice-id-${i}`) || `new-${randomId(6)}`, label: s(`choice-label-${i}`), outcome: s(`choice-outcome-${i}`) }))
      .filter((c) => c.label || c.outcome),
    links: link ? [{ to: link, type: 'REFERENCES', title: '' }] : [],
  };
  const parsed = forkDocSchema.safeParse(draft);
  if (parsed.success) return { doc: parsed.data, issues: [] };
  // Handed back as typed, so that nothing is lost to one mistake. In practice this is a source without https://.
  return { doc: draft, issues: parsed.error.issues.slice(0, 3).map((i) => ({ level: 'error', code: 'shape', message: `Not saved yet. ${i.path[0] === 'citations' ? `Source ${Number(i.path[1]) + 1}: ${i.message}` : i.message}.` })) };
}

interface ForkPage {
  record?: JunctionRecord;
  parent: JunctionRecord | null;
  choiceNumber: number | null;
  doc: ForkDoc;
  q?: string;
  targets?: Target[];
  issues?: Issue[];
  notice?: string;
  status?: 429;
}
const asTarget = (x: Card): Target => ({ id: x.id, title: x.title, from: x.passage?.title ?? 'A Fork', text: x.body });
/** Places a Fork could join: what was searched for, or the opening steps of the newest stories. */
async function targets(c: Ctx, q: string): Promise<Target[]> {
  const db = c.env.DB;
  if (!q) return (await openingSteps(db, 4)).map(asTarget);
  const hits = await search(db, q, { limit: 8 });
  // A story found by its own title is offered at its opening step.
  const [opening, cards] = await Promise.all([
    openingSteps(db, 8, hits.filter((h) => h.kind === 'passage').map((h) => h.id)),
    cardsByIds(db, hits.filter((h) => h.kind !== 'passage').map((h) => h.id)),
  ]);
  const seen = new Set<string>();
  return [...opening, ...cards].filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 8).map(asTarget);
}

async function forkPage(c: Ctx, p: ForkPage) {
  const story = p.parent?.card.passage && !p.record ? await passageById(c.env.DB, p.parent.card.passage.id) : null;
  const steps = story?.doc.junctions.map((j, i): [string, string] => [j.id, `Step ${i + 1}: ${j.title}`]);
  const label = p.choiceNumber && p.parent?.choices[p.choiceNumber - 1]?.label;
  return page(
    c,
    { title: p.record ? p.doc.title || 'Untitled Fork' : 'Add a quick Fork', section: 'create', noindex: true, status: p.status ?? (p.issues && hasErrors(p.issues) ? 422 : 200) },
    <ForkForm
      parent={p.parent && { ...asTarget(p.parent.card), steps }}
      choice={label ? { number: p.choiceNumber!, label } : null}
      q={p.q ?? ''}
      targets={p.parent ? [] : (p.targets ?? (await targets(c, '')))}
      doc={p.doc}
      id={p.record?.card.id ?? null}
      status={p.record?.card.status ?? 'draft'}
      reviewNote={p.record?.fork?.reviewNote ?? ''}
      aiFloor={p.record?.fork?.aiFloor ?? null}
      issues={p.issues ?? []}
      notice={p.notice}
      ai={aiCapability(c.env)}
      work={p.record ? [] : await workOf(c)}
    />,
  );
}

async function openParent(c: Ctx, id: string | undefined): Promise<JunctionRecord | null> {
  const parent = id ? await junctionById(c.env.DB, id) : null;
  return parent?.card.status === 'published' ? parent : null;
}
const choiceNumber = (raw: string | undefined, parent: JunctionRecord | null) => {
  const n = Number(raw);
  return parent && Number.isInteger(n) && parent.choices[n - 1] ? n : null;
};

create.get('/create/fork', limited('RL_SEARCH', (c) => !!c.req.query('q')), async (c) => {
  if (!c.get('user')) return page(c, { title: 'Create', ...ABOUT }, <CreateDoor mode="fork" />);
  const parent = await openParent(c, c.req.query('from'));
  const q = (c.req.query('q') ?? '').slice(0, 200).trim();
  return forkPage(c, { parent, choiceNumber: choiceNumber(c.req.query('choice'), parent), doc: blank(), q, targets: parent ? [] : await targets(c, q) });
});

create.post('/create/fork', async (c) => {
  const body = await readForkForm(c);
  const parent = await openParent(c, body.from);
  const n = choiceNumber(body.choice, parent);
  const { doc, issues } = forkFromForm(body, null);
  if (!parent) issues.unshift({ level: 'error', code: 'parent', message: 'Choose the story you want to add to.' });
  if (!doc.body) issues.push({ level: 'error', code: 'body', message: 'Say what happened in your case.' });
  if (!parent || issues.length) return forkPage(c, { parent, choiceNumber: n, doc, issues });
  const user = c.get('user')!;
  const refused = await spend(c, `save:${user.id}`, RATES.save, 'You are saving too often. Please wait a moment.');
  if (refused) return refused;
  const id = await createFork(c.env.DB, user.id, parent.card.id, n ? parent.choices[n - 1]!.id : null, doc);
  return afterSave(c, id, body.intent);
});

async function ownFork(c: Ctx, id: string): Promise<JunctionRecord | null> {
  const r = await junctionById(c.env.DB, id);
  return r?.fork && r.card.author.id === c.get('user')!.id ? r : null;
}
const isEditable = (status: string) => status === 'draft' || status === 'returned';

async function afterSave(c: Ctx, id: string, intent: ForkForm['intent']) {
  if (intent === 'preview') return c.redirect(`/j/${id}`, 303);
  if (intent === 'save') return c.redirect(`/create/fork/${id}?saved`, 303);
  const record = (await ownFork(c, id))!;
  const parent = await openParent(c, record.fork!.parent?.id);
  const doc = forkDoc(record);
  const again = (issues: Issue[], status?: 429) => forkPage(c, { record, parent, choiceNumber: null, doc, issues, status, notice: 'Saved as a draft.' });
  const issues = validateFork(doc);
  if (!record.fork!.parent) issues.unshift({ level: 'error', code: 'parent', message: 'The story you added this to is no longer here.' });
  if (hasErrors(issues)) return again(issues);
  const refused = await spendSubmission(c.env.DB, c.get('user')!, 'fork');
  if (refused) {
    c.header('retry-after', String(refused.retryAfter));
    return again([{ level: 'error', code: 'rate', message: refused.message }], 429);
  }
  await setForkStatus(c.env.DB, id, 'pending');
  return c.redirect(`/create/fork/${id}?submitted`, 303);
}

create.get('/create/fork/:id', async (c) => {
  const record = await ownFork(c, c.req.param('id'));
  if (!record) return notFound(c);
  const parent = record.fork!.parent ? await junctionById(c.env.DB, record.fork!.parent.id) : null;
  const n = parent ? parent.choices.findIndex((x) => x.id === record.fork!.parent!.choiceId) + 1 || null : null;
  const doc = forkDoc(record);
  const saved = c.req.query('saved') !== undefined;
  const notice = saved ? 'Saved as a draft.' : undefined;
  // Problems are shown as advice until the author actually tries to submit.
  const issues = saved ? validateFork(doc).map((i) => ({ ...i, level: 'warning' as const })) : [];
  return forkPage(c, { record, parent, choiceNumber: n, doc, notice, issues });
});

create.post('/create/fork/:id', async (c) => {
  const record = await ownFork(c, c.req.param('id'));
  if (!record) return notFound(c);
  if (!isEditable(record.card.status)) return c.redirect(`/create/fork/${record.card.id}`, 303);
  const body = await readForkForm(c);
  const user = c.get('user')!;
  const refused = await spend(c, `save:${user.id}`, RATES.save, 'You are saving too often. Please wait a moment.');
  if (refused) return refused;
  const parent = record.fork!.parent;
  const { doc, issues } = forkFromForm(body, record.fork!.aiFloor);
  if (issues.length) return forkPage(c, { record, parent: await openParent(c, parent?.id), choiceNumber: null, doc, issues });
  await saveFork(c.env.DB, record.card.id, parent?.id ?? null, parent?.choiceId ?? null, doc);
  return afterSave(c, record.card.id, body.intent);
});

create.post('/create/fork/:id/withdraw', async (c) => {
  const record = await ownFork(c, c.req.param('id'));
  if (!record) return notFound(c);
  if (['pending', 'published'].includes(record.card.status)) await setForkStatus(c.env.DB, record.card.id, 'draft');
  return c.redirect(`/create/fork/${record.card.id}`, 303);
});
create.post('/create/fork/:id/delete', async (c) => {
  const record = await ownFork(c, c.req.param('id'));
  if (!record) return notFound(c);
  await readForm(c, {});
  await deleteFork(c.env.DB, record.card.id);
  return c.redirect('/create', 303);
});

const download = (c: Ctx, body: string, type: string, filename: string) =>
  c.body(body, 200, { 'content-type': `${type}; charset=utf-8`, 'content-disposition': `attachment; filename="${filename}"` });

create.get('/create/fork/:id/:file{export\\.(?:json|md)}', async (c) => {
  const record = await ownFork(c, c.req.param('id'));
  if (!record) return notFound(c);
  const { card } = record;
  const { origin } = c.get('site');
  const doc = forkDoc(record);
  if (c.req.param('file').endsWith('.json')) {
    const content = { id: card.id, status: card.status, attachedTo: record.fork!.parent, document: doc };
    return download(c, JSON.stringify(envelope('fork', origin, content), null, 2), 'application/json', `${card.id}.json`);
  }
  const meta = { author: `${card.author.name} (@${card.author.handle})`, status: card.status, publishedAt: card.publishedAt, url: `${origin}/j/${card.id}` };
  return download(c, forkToMarkdown(doc, meta, record.fork!.parent?.title), 'text/markdown', `${card.id}.md`);
});

// ------------------------------------------------------------- Passages

/** A new Passage opens with one step and two empty choices, so there is always somewhere to begin. */
function starterPassage(title: string): PassageDoc {
  const start = `jn_${randomId()}`;
  const choice = () => ({ id: `ch_${randomId()}`, label: '', outcome: '', next: null, ending: false, onRecord: false, effects: [], requires: [], leans: [] });
  return {
    title, standfirst: '', pillar: 'trades', domain: '', setting: '', stamp: 'SCENARIO', aiDisclosure: 'human-written', state: [], start, citations: [],
    junctions: [{ id: start, title: '', body: '', choices: [choice(), choice()], links: [] }],
  };
}

export async function ownPassage(c: Ctx, id: string): Promise<PassageRecord | null> {
  const p = await passageById(c.env.DB, id);
  return p?.author.id === c.get('user')!.id ? p : null;
}

create.post('/create/passage', async (c) => {
  const title = (await readForm(c, { title: line(120) })).title.trim();
  const user = c.get('user')!;
  const refused = await spend(c, `create:${user.id}`, RATES.create, 'You have started a lot of drafts today. Please finish one of them first.');
  if (refused) return refused;
  return c.redirect(`/create/passage/${await createPassage(c.env.DB, user.id, starterPassage(title))}`, 303);
});

create.get('/create/passage/:id', async (c) => {
  const passage = await ownPassage(c, c.req.param('id'));
  if (!passage) return notFound(c);
  return page(c, { title: passage.doc.title || 'Untitled story', section: 'create', noindex: true, script: 'composer' }, <ComposerView passage={passage} doc={passage.doc} ai={aiCapability(c.env)} work={[]} />);
});

create.post('/create/passage/:id/withdraw', async (c) => {
  const passage = await ownPassage(c, c.req.param('id'));
  if (!passage) return notFound(c);
  if (['pending', 'published'].includes(passage.status)) await setPassageStatus(c.env.DB, passage.id, 'draft');
  return c.redirect(`/create/passage/${passage.id}`, 303);
});
create.post('/create/passage/:id/delete', async (c) => {
  const passage = await ownPassage(c, c.req.param('id'));
  if (!passage) return notFound(c);
  await readForm(c, {});
  await deletePassage(c.env.DB, passage.id);
  return c.redirect('/create', 303);
});
create.get('/create/passage/:id/:file{export\\.(?:json|md)}', async (c) => {
  const passage = await ownPassage(c, c.req.param('id'));
  if (!passage) return notFound(c);
  const { origin } = c.get('site');
  if (c.req.param('file').endsWith('.json')) {
    const content = { id: passage.id, status: passage.status, publishedAt: passage.publishedAt, document: passage.doc };
    return download(c, JSON.stringify(envelope('passage', origin, content), null, 2), 'application/json', `${passage.slug}.json`);
  }
  return download(c, passageToMarkdown(passage.doc, passageMeta(passage, origin)), 'text/markdown', `${passage.slug}.md`);
});
