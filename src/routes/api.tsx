import { Hono } from 'hono';
import * as desk from '../ai/features/desk';
import * as studioAi from '../ai/features/studio';
import { crosslinkPrompt, debriefPrompt, forkPrompt, glossaryPrompt, passagePrompt, translatePrompt, triagePrompt } from '../ai/prompts';
import type { Feature } from '../ai/feature';
import { aiCapability, featureById, runFeature } from '../ai/service';
import { readerKey } from '../auth/sessions';
import { aiAllowance } from '../ai/allowance';
import { RATES } from '../config';
import type { App, Ctx } from '../context';
import { backlinks, cardsByIds, forks, junctionById } from '../db/junctions';
import { openReports } from '../db/moderation';
import { createPassage, ownsIds, passageById, passageBySlug, raiseAiFloor, savePassage, setPassageStatus, settleSlug } from '../db/passages';
import { latestRun } from '../db/runs';
import { search } from '../db/search';
import { limited, requireUser, spend, tooMany } from '../guards';
import { line, readForm } from '../lib/form';
import { replay } from '../lib/engine';
import { nameSteps } from '../lib/naming';
import { DISCLOSURES, type PassageDoc, passageDocSchema } from '../lib/schema';
import { hasErrors, validatePassage } from '../lib/validator';
import { AiResult } from '../views/ai';
import { page } from '../views/layout';
import { Message } from '../views/pages';
import { pathRows } from './read';
import { ownPassage, spendSubmission } from './studio';

export const api = new Hono<App>();

/** What this deployment can do. Safe to publish: it carries no configuration. */
api.get('/api/capabilities', (c) => c.json({ name: c.get('site').name, ai: aiCapability(c.env) }));

api.use('/api/*', requireUser);

/** Reads a Passage sent by the writing page, giving a name to any step without one. */
async function readPassage(c: Ctx, id: string): Promise<{ doc: PassageDoc } | { refused: Response }> {
  const parsed = passageDocSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { refused: bad(c, `Could not save. ${issue?.path[0] === 'citations' ? `Source ${Number(issue.path[1]) + 1}: ${issue.message}` : 'Something on this page is too long or in the wrong place'}.`, 422) };
  }
  if (!(await ownsIds(c.env.DB, id, parsed.data))) return { refused: bad(c, 'Those IDs belong to another story.', 409) };
  return { doc: nameSteps(parsed.data) };
}

const bad = (c: Ctx, message: string, status: 400 | 404 | 409 | 422 = 400) => c.json({ ok: false as const, message }, status);

/** Called the first time a new Passage is saved. */
api.post('/api/passages', async (c) => {
  const user = c.get('user')!;
  const refused = await spend(c, `create:${user.id}`, RATES.create, 'You have started a lot of drafts today. Please finish one of them first.');
  if (refused) return refused;
  const read = await readPassage(c, '');
  if ('refused' in read) return read.refused;
  const id = await createPassage(c.env.DB, user.id, read.doc);
  return c.json({ ok: true as const, id, slug: (await passageById(c.env.DB, id))!.slug }, 201);
});

api.put('/api/passages/:id', async (c) => {
  const passage = await ownPassage(c, c.req.param('id'));
  if (!passage) return bad(c, 'This Passage is not yours, or it no longer exists.', 404);
  if (passage.status !== 'draft' && passage.status !== 'returned') return bad(c, 'Take it back before editing.', 409);
  const user = c.get('user')!;
  const tooOften = await spend(c, `save:${user.id}`, RATES.save, 'You are saving too often. Please wait a moment.');
  if (tooOften) return tooOften;
  const read = await readPassage(c, passage.id);
  if ('refused' in read) return read.refused;
  const { doc } = read;
  // The disclosure can be raised by the author but never taken below what the AI tools have already done.
  const least = passage.aiFloor ? DISCLOSURES.indexOf(passage.aiFloor) : 0;
  doc.aiDisclosure = DISCLOSURES[Math.max(DISCLOSURES.indexOf(doc.aiDisclosure), least)]!;
  await savePassage(c.env.DB, passage.id, doc);
  return c.json({ ok: true as const, savedAt: Date.now(), aiDisclosure: doc.aiDisclosure });
});

api.post('/api/passages/:id/submit', async (c) => {
  const passage = await ownPassage(c, c.req.param('id'));
  if (!passage) return bad(c, 'This Passage is not yours, or it no longer exists.', 404);
  if (passage.status !== 'draft' && passage.status !== 'returned') return bad(c, 'It has already been submitted.', 409);
  // Judged on what is stored, not on anything the browser claims.
  const issues = validatePassage(passage.doc);
  if (hasErrors(issues)) return c.json({ ok: false as const, message: 'There are still a few things to fix.', issues }, 422);
  const refused = await spendSubmission(c.env.DB, c.get('user')!, 'passage');
  if (refused) return tooMany(c, refused.message, refused.retryAfter);
  await settleSlug(c.env.DB, passage);
  await setPassageStatus(c.env.DB, passage.id, 'pending');
  return c.json({ ok: true as const });
});

api.get('/api/junctions', limited('RL_SEARCH'), async (c) => {
  const hits = await search(c.env.DB, (c.req.query('q') ?? '').slice(0, 200), { limit: 8 });
  return c.json({ results: hits.filter((h) => h.kind !== 'passage').map(({ id, title, context, stamp }) => ({ id, title, context, stamp })) });
});

// ------------------------------------------------------------------- AI

interface Job {
  prompt: string;
  /** False where the entry is private testimony, which must not leak into a web search. */
  web?: boolean;
  /** Draft to be marked as AI-assisted once the tool has succeeded. */
  mark?: { table: 'passages' | 'junctions'; id: string };
  /** Adjusts the validated reply using data the model did not have. */
  finish?: (result: unknown) => Promise<unknown>;
}

/** Works out what a tool should read, checking that this person may use it on that entry. */
async function prepare(c: Ctx, feature: Feature, body: Record<string, string>): Promise<Job | null> {
  const db = c.env.DB;
  const user = c.get('user')!;
  switch (feature.id) {
    case studioAi.editor.id:
    case studioAi.consistency.id:
    case studioAi.privacy.id:
    case studioAi.citations.id: {
      if (body.passage) {
        const p = await ownPassage(c, body.passage);
        return p && { prompt: passagePrompt(p.doc), web: p.doc.stamp !== 'LIVED REPORT', mark: { table: 'passages', id: p.id } };
      }
      const f = body.fork ? await junctionById(db, body.fork) : null;
      return f?.fork && f.card.author.id === user.id ? { prompt: forkPrompt(f), web: f.card.stamp !== 'LIVED REPORT', mark: { table: 'junctions', id: f.card.id } } : null;
    }
    case studioAi.translate.id: {
      const p = body.passage ? await ownPassage(c, body.passage) : null;
      const j = p?.doc.junctions.find((x) => x.id === body.junction);
      return p && j ? { prompt: translatePrompt(j) } : null;
    }
    case studioAi.crosslinks.id: {
      const j = body.junction ? await junctionById(db, body.junction) : null;
      if (!j || (j.card.status !== 'published' && j.card.author.id !== user.id)) return null;
      const candidates = await crosslinkCandidates(db, j.card);
      const known = new Map(candidates.map((x) => [x.id, x.title]));
      return {
        prompt: crosslinkPrompt(j.card, candidates),
        finish: async (r) => ({
          suggestions: (r as { suggestions: { id: string }[] }).suggestions.filter((s) => known.has(s.id)).slice(0, 4).map((s) => ({ ...s, title: known.get(s.id) })),
        }),
      };
    }
    case desk.glossary.id: {
      const j = body.junction ? await junctionById(db, body.junction) : null;
      return j?.card.status === 'published' ? { prompt: glossaryPrompt(j.card.domain, { title: j.card.title, body: j.card.body, choices: j.choices }) } : null;
    }
    case desk.debrief.id: {
      const p = body.passage ? await passageBySlug(db, body.passage) : null;
      if (p?.status !== 'published') return null;
      const run = await latestRun(db, await readerKey(c), p.id);
      const walk = replay(p.doc, run?.path ?? []);
      if (!walk.finished) return null;
      const links = (await Promise.all(walk.steps.map((s) => backlinks(db, s.junction.id)))).flat().filter((l) => l.card.kind === 'fork');
      return { prompt: debriefPrompt(p, await pathRows(db, walk), links) };
    }
    case desk.triage.id: {
      if (user.role !== 'admin') return null;
      const id = body.passage || body.fork || '';
      const reports = (await openReports(db)).filter((r) => r.targetId === id).map((r) => `${r.reason}: ${r.detail}`);
      if (body.passage) {
        const p = await passageById(db, id);
        return p && { prompt: triagePrompt(passagePrompt(p.doc), reports) };
      }
      const f = await junctionById(db, id);
      return f?.fork ? { prompt: triagePrompt(forkPrompt(f), reports) } : null;
    }
    default:
      return null;
  }
}

const STOP = new Set('about after again against because before being between could every first other should since their there these thing think those through under until where which while would years'.split(' '));
/** Up to 16 published entries that share vocabulary with the subject, topped up with recent Forks. */
async function crosslinkCandidates(db: D1Database, subject: { id: string; title: string; body: string; passage: { id: string } | null }) {
  const counts = new Map<string, number>();
  for (const w of `${subject.title} ${subject.title} ${subject.body}`.toLowerCase().match(/\p{L}{5,}/gu) ?? []) {
    if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const words = [...counts].toSorted((a, b) => b[1] - a[1]).slice(0, 9).map(([w]) => w);
  const hits = words.length ? await search(db, words[0]!, { extra: words.slice(1), limit: 24 }) : [];
  const [found, recent] = await Promise.all([
    cardsByIds(db, hits.filter((h) => h.kind !== 'passage').map((h) => h.id)),
    forks(db, { status: 'published', limit: 8 }),
  ]);
  // A place is kept for recent Forks, which are the likeliest to come from an unexpected field.
  const seen = new Set<string>([subject.id]);
  return [...found.slice(0, 10), ...recent, ...found.slice(10)]
    .filter((x) => (!subject.passage || x.passage?.id !== subject.passage.id) && !seen.has(x.id) && seen.add(x.id))
    .slice(0, 16)
    .toSorted((a, b) => a.id.localeCompare(b.id));
}

api.post('/api/ai/:feature', async (c) => {
  const feature = featureById(c.req.param('feature'));
  if (!feature || feature.id === desk.meaning.id) return bad(c, 'There is no such tool.', 404);
  const wantsJson = c.req.header('accept')?.includes('application/json');
  const respond = (message: string, status: 404 | 503) =>
    wantsJson
      ? c.json({ ok: false as const, message }, status)
      : page(c, { title: feature.name, noindex: true }, <Message title={feature.name}><p>{message}</p></Message>);
  if (!aiCapability(c.env).enabled) return respond((await runFeature(c.env, '', feature, '') as { message: string }).message, 503);

  const user = c.get('user')!;
  const allowed = await aiAllowance(c);
  if (!allowed.ok) return tooMany(c, allowed.message, allowed.retryAfter);
  const job = await prepare(c, feature, await readForm(c, { passage: line(100), junction: line(64), fork: line(64) }));
  if (!job) return respond('You cannot use this tool on that story.', 404);
  const outcome = await runFeature(c.env, user.id, feature, job.prompt, { web: job.web });
  if (!outcome.ok) {
    if (['limit', 'site-limit', 'busy'].includes(outcome.reason)) return tooMany(c, outcome.message, outcome.retryAfter);
    c.header('retry-after', String(outcome.retryAfter));
    return respond(outcome.message, 503);
  }
  if (job.mark && feature.floor) await raiseAiFloor(c.env.DB, job.mark.table, job.mark.id, feature.floor);
  const result = job.finish ? await job.finish(outcome.result) : outcome.result;
  const view = <AiResult feature={feature.id} answer={{ ...outcome, result }} />;
  if (!wantsJson) return page(c, { title: feature.name, noindex: true }, <Message title={feature.name}>{view}</Message>);
  return c.json({ ok: true as const, cached: outcome.cached, result, sources: outcome.sources, html: String(await view), aiDisclosure: job.mark ? feature.floor : undefined });
});

/** Called when an author accepts a drafted translation, so that the disclosure is recorded at once. */
api.post('/api/passages/:id/translated', async (c) => {
  const passage = await ownPassage(c, c.req.param('id'));
  if (!passage) return bad(c, 'This Passage is not yours, or it no longer exists.', 404);
  await raiseAiFloor(c.env.DB, 'passages', passage.id, 'translated with AI');
  return c.json({ ok: true as const, aiDisclosure: 'translated with AI' });
});
