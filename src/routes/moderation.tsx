import { Hono } from 'hono';
import { aiCapability } from '../ai/service';
import { RATES } from '../config';
import type { App, Ctx } from '../context';
import { cardsByIds, forkDoc, forks, junctionById, setForkStatus } from '../db/junctions';
import { createReport, lastWeek, logAction, openReports, recentLog, REPORT_REASONS, reportById, type ReportReason, resolveReport } from '../db/moderation';
import { passageById, passagesByIds, passagesByStatus, setPassageStatus } from '../db/passages';
import { notify, notifyFollowers } from '../db/social';
import { recentUsers, setStanding } from '../db/users';
import { addressKey, requireAdmin, untilNext } from '../guards';
import { allow } from '../db/limits';
import { line, readForm } from '../lib/form';
import { validateFork, validatePassage } from '../lib/validator';
import { page } from '../views/layout';
import { DeskView, ReportView, ReviewView } from '../views/moderation';
import { Message, notFound } from '../views/pages';

export const moderation = new Hono<App>();

// ------------------------------------------------------ Public reporting

async function reportTarget(c: Ctx, type: string | undefined, id: string | undefined) {
  if (!id) return null;
  if (type === 'passage') return (await passagesByIds(c.env.DB, [id]))[0] ?? null;
  return type === 'junction' ? ((await cardsByIds(c.env.DB, [id]))[0] ?? null) : null;
}
moderation.get('/report', async (c) => {
  const { type, id } = c.req.query();
  const target = await reportTarget(c, type, id);
  if (!target) return notFound(c);
  return page(c, { title: 'Report a story', noindex: true }, <ReportView type={type!} id={id!} title={target.title} />);
});
moderation.post('/report', async (c) => {
  const body = await readForm(c, { type: line(20), id: line(64), reason: line(40), detail: line(1000) });
  const target = await reportTarget(c, body.type, body.id);
  if (!target || !Object.hasOwn(REPORT_REASONS, body.reason)) return notFound(c);
  const key = `report:${await addressKey(c)}`;
  if (!(await allow(c.env.DB, key, RATES.report.limit, RATES.report.window))) {
    c.header('retry-after', String(untilNext(RATES.report.window)));
    return page(c, { title: 'Report a story', noindex: true, status: 429 }, <ReportView type={body.type} id={body.id} title={target.title} error="You have sent several reports today. We are reading them now." />);
  }
  await createReport(c.env.DB, {
    type: body.type as 'passage' | 'junction',
    id: body.id,
    reporterId: c.get('user')?.id ?? null,
    reason: body.reason as ReportReason,
    detail: body.detail.trim(),
  });
  return page(
    c,
    { title: 'Report sent', noindex: true },
    <Message title="Thank you. A person will read it"><p>If the entry breaks the <a href="/charter">Charter</a> it will be hidden or sent back to its author.</p><p><a class="btn" href="/">Back to the front page</a></p></Message>,
  );
});

// ------------------------------------------------------ Moderation desk

moderation.use('/moderation', requireAdmin);
moderation.use('/moderation/*', requireAdmin);

moderation.get('/moderation', async (c) => {
  const db = c.env.DB;
  const q = (c.req.query('q') ?? '').slice(0, 24);
  const [passages, waiting, reports, log, users, week] = await Promise.all([
    passagesByStatus(db, 'pending'),
    forks(db, { status: 'pending', oldestFirst: true }),
    openReports(db),
    recentLog(db),
    recentUsers(db, q, 20),
    lastWeek(db),
  ]);
  return page(c, { title: 'Moderation desk', noindex: true }, <DeskView passages={passages} forks={waiting} reports={reports} log={log} users={users} week={week!} q={q} />);
});

moderation.get('/moderation/passage/:id', async (c) => {
  const p = await passageById(c.env.DB, c.req.param('id'));
  if (!p) return notFound(c);
  const reports = (await openReports(c.env.DB)).filter((r) => r.targetId === p.id);
  return page(
    c,
    { title: `Review: ${p.doc.title}`, noindex: true },
    <ReviewView type="passage" id={p.id} title={p.doc.title} status={p.status} author={p.author} passage={p} junction={null} issues={validatePassage(p.doc)} reports={reports} ai={aiCapability(c.env)} />,
  );
});

moderation.get('/moderation/junction/:id', async (c) => {
  const j = await junctionById(c.env.DB, c.req.param('id'));
  if (!j) return notFound(c);
  // A Junction inside a Passage is reviewed as part of the whole.
  if (!j.fork) return c.redirect(`/moderation/passage/${j.card.passage!.id}`);
  const reports = (await openReports(c.env.DB)).filter((r) => r.targetId === j.card.id);
  return page(
    c,
    { title: `Review: ${j.card.title}`, noindex: true },
    <ReviewView type="junction" id={j.card.id} title={j.card.title} status={j.card.status} author={j.card.author} passage={null} junction={j} issues={validateFork(forkDoc(j))} reports={reports} ai={aiCapability(c.env)} />,
  );
});

const DECISIONS = { publish: 'published', return: 'returned', hide: 'hidden' } as const;

moderation.post('/moderation/:type{passage|junction}/:id', async (c) => {
  const db = c.env.DB;
  const type = c.req.param('type') as 'passage' | 'junction';
  const id = c.req.param('id');
  const body = await readForm(c, { decision: line(12), note: line(600) });
  const status = Object.hasOwn(DECISIONS, body.decision) ? DECISIONS[body.decision as keyof typeof DECISIONS] : undefined;
  const note = body.note.trim();
  const passage = type === 'passage' ? await passageById(db, id) : null;
  const fork = type === 'junction' ? await junctionById(db, id) : null;
  const target = passage ? { title: passage.doc.title, author: passage.author, href: `/p/${passage.slug}` } : fork?.fork ? { title: fork.card.title, author: fork.card.author, href: `/j/${id}` } : null;
  if (!target || !status) return notFound(c);
  if (status !== 'published' && !note) {
    return page(c, { title: 'A note is needed', noindex: true, status: 422 }, <Message title="Please add a note"><p>We always tell writers why we returned or hid their work.</p><p><a class="btn" href={`/moderation/${type}/${id}`}>Go back</a></p></Message>);
  }
  const wasPublished = (passage?.status ?? fork?.card.status) === 'published';
  if (passage) await setPassageStatus(db, id, status, note);
  else await setForkStatus(db, id, status, note);

  const draftHref = `/create/${passage ? 'passage' : 'fork'}/${id}`;
  const messages = {
    published: [`‘${target.title}’ has been published.`, target.href],
    returned: [`‘${target.title}’ has come back with a note.`, draftHref],
    hidden: [`‘${target.title}’ has been hidden by a moderator.`, draftHref],
  } as const;
  const [message, href] = messages[status];
  await notify(db, target.author.id, status, id, message, href);
  if (status === 'published' && fork?.fork?.parent && !wasPublished) {
    const parent = await junctionById(db, fork.fork.parent.id);
    if (parent && parent.card.author.id !== target.author.id) {
      await notify(db, parent.card.author.id, 'fork', id, `${target.author.name} branched off ‘${parent.card.title}’.`, target.href);
    }
    // A Fork of a Fork still belongs to the story at the root.
    let root = parent;
    for (let i = 0; i < 6 && root?.fork?.parent; i++) root = await junctionById(db, root.fork.parent.id);
    const story = root?.card.passage;
    if (story) await notifyFollowers(db, story.id, id, `There is a new Fork of ‘${story.title}’: ‘${target.title}’.`, target.href, [target.author.id, parent!.card.author.id]);
  }
  await logAction(db, c.get('user')!.id, status, type, id, note);
  return c.redirect('/moderation', 303);
});

moderation.post('/moderation/report/:id', async (c) => {
  const report = await reportById(c.env.DB, c.req.param('id'));
  const { status } = await readForm(c, { status: line(12) });
  if (!report || (status !== 'upheld' && status !== 'dismissed')) return notFound(c);
  await resolveReport(c.env.DB, report.id, status, '');
  await logAction(c.env.DB, c.get('user')!.id, `report ${status}`, report.type, report.targetId);
  // An upheld report still needs a decision about the entry itself.
  return c.redirect(status === 'upheld' && report.title ? `/moderation/${report.type}/${report.targetId}` : '/moderation', 303);
});

moderation.post('/moderation/user/:id', async (c) => {
  const { standing } = await readForm(c, { standing: line(12) });
  if (standing !== 'new' && standing !== 'trusted' && standing !== 'suspended') return notFound(c);
  await setStanding(c.env.DB, c.req.param('id'), standing);
  await logAction(c.env.DB, c.get('user')!.id, `marked ${standing}`, 'user', c.req.param('id'));
  return c.redirect('/moderation', 303);
});
