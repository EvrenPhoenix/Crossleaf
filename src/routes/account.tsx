import { Hono, type MiddlewareHandler } from 'hono';
import { getAuthProvider } from '../auth';
import { endOtherSessions, endSession, sessionsOf } from '../auth/sessions';
import { RATES } from '../config';
import type { App, Ctx } from '../context';
import { first } from '../db/core';
import { forkDoc, forks, junctionById } from '../db/junctions';
import { allow, ipKey } from '../db/limits';
import { passageById, passagesByAuthor } from '../db/passages';
import { claimAdmin, personalData, updateProfile } from '../db/users';
import { requireUser, safeNext } from '../guards';
import { safeEqual } from '../lib/crypto';
import { envelope, forkToMarkdown, passageMeta, passageToMarkdown } from '../lib/export';
import { AccountView, ClaimAdminView, RecoverView, RegisterView, SignInView } from '../views/account';
import { page } from '../views/layout';
import { authContext, passkeyOrigin } from './auth';

export const account = new Hono<App>();

const form = async (c: Ctx) => (await c.req.parseBody()) as Record<string, string | undefined>;
const clientKey = (c: Ctx) => ipKey(c.env.DB, c.req.header('cf-connecting-ip') ?? 'local');
const SLOW_DOWN = 'Too many attempts. Please wait and try again later.';

/** A passkey only works at the site's own address, so anyone who arrived by another one is sent there first. */
const atHome: MiddlewareHandler<App> = async (c, next) => {
  const url = new URL(c.req.url);
  const home = passkeyOrigin(c);
  return url.origin === home ? next() : c.redirect(home + url.pathname + url.search);
};

account.get('/sign-in', atHome, (c) => {
  const next = safeNext(c.req.query('next'));
  return c.get('user') ? c.redirect(next) : page(c, { title: 'Sign in', section: 'account', noindex: true, script: 'auth' }, <SignInView next={next} />);
});
account.get('/register', atHome, (c) => {
  const next = safeNext(c.req.query('next'));
  return c.get('user') ? c.redirect(next) : page(c, { title: 'Create an account', section: 'account', noindex: true, script: 'auth' }, <RegisterView next={next} />);
});
account.get('/recover', atHome, (c) => page(c, { title: 'Recover your account', section: 'account', noindex: true, script: 'auth' }, <RecoverView />));

account.post('/sign-out', async (c) => {
  await endSession(c);
  return c.redirect('/', 303);
});

const noAdminYet = async (c: Ctx) => !(await first(c.env.DB.prepare(`SELECT 1 FROM users WHERE role = 'admin'`)));

const NOTICES: Record<string, string> = {
  saved: 'Saved.',
  renamed: 'Username changed.',
  added: 'New passkey added.',
  removed: 'Passkey removed.',
  ended: 'Signed out there.',
};
async function accountPage(c: Ctx, p: { error?: string; notice?: string } = {}) {
  const user = c.get('user')!;
  const provider = getAuthProvider(c.env);
  const ctx = authContext(c);
  const [canClaim, passkeys, recoveryKey, sessions] = await Promise.all([
    !!c.env.ADMIN_BOOTSTRAP_TOKEN && user.role !== 'admin' && noAdminYet(c),
    provider.passkeys.list(ctx, user.id),
    provider.recoveryKey.status(ctx, user.id),
    sessionsOf(c.env.DB, user.id),
  ]);
  return page(
    c,
    { title: 'Your account', section: 'account', noindex: true, script: 'auth', status: p.error ? 422 : 200 },
    <AccountView user={user} passkeys={passkeys} recoveryKey={recoveryKey} sessions={sessions} sessionId={c.get('sessionId')!} canClaim={canClaim} {...p} />,
  );
}
account.use('/account', requireUser);
account.use('/account/*', requireUser);
account.get('/account', (c) => accountPage(c, { notice: NOTICES[c.req.query('done') ?? ''] }));

account.post('/account/profile', async (c) => {
  const body = await form(c);
  const user = c.get('user')!;
  const email = (body.email ?? '').trim().slice(0, 200) || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return accountPage(c, { error: 'That email address does not look right.' });
  await updateProfile(c.env.DB, user.id, { name: (body.name ?? '').trim().slice(0, 60) || user.handle, bio: (body.bio ?? '').trim().slice(0, 300), email });
  return c.redirect('/account?done=saved', 303);
});

account.post('/account/sessions/end', async (c) => {
  const { id } = await form(c);
  await endOtherSessions(c.env.DB, c.get('user')!.id, c.get('sessionId')!, id || null);
  return c.redirect('/account?done=ended', 303);
});

async function ownWork(c: Ctx) {
  const user = c.get('user')!;
  const db = c.env.DB;
  const [passages, myForks] = await Promise.all([passagesByAuthor(db, user.id), forks(db, { authorId: user.id, limit: 1000 })]);
  return {
    passages: (await Promise.all(passages.map((p) => passageById(db, p.id)))).filter((p) => p !== null),
    forks: (await Promise.all(myForks.map((f) => junctionById(db, f.id)))).filter((f) => f !== null),
  };
}

account.get('/account/export.json', async (c) => {
  const user = c.get('user')!;
  const { origin } = c.get('site');
  const [work, held] = await Promise.all([ownWork(c), personalData(c.env.DB, user.id)]);
  c.header('content-disposition', `attachment; filename="${user.handle}-export.json"`);
  return c.json(
    envelope('account', origin, {
      profile: { handle: user.handle, name: user.name, bio: user.bio, email: user.email, weeklyDigest: user.digest, joinedAt: new Date(user.createdAt).toISOString() },
      passages: work.passages.map((p) => ({ id: p.id, status: p.status, publishedAt: p.publishedAt, document: p.doc })),
      forks: work.forks.map((f) => ({ id: f.card.id, status: f.card.status, attachedTo: f.fork?.parent, document: forkDoc(f) })),
      ...held,
    }),
  );
});

account.get('/account/export.md', async (c) => {
  const user = c.get('user')!;
  const { origin } = c.get('site');
  const work = await ownWork(c);
  const parts = [
    ...work.passages.map((p) => passageToMarkdown(p.doc, passageMeta(p, origin))),
    ...work.forks.map((f) =>
      forkToMarkdown(
        forkDoc(f),
        { author: `${user.name} (@${user.handle})`, status: f.card.status, publishedAt: f.card.publishedAt, url: `${origin}/j/${f.card.id}` },
        f.fork?.parent?.title,
      ),
    ),
  ];
  return c.body(parts.join('\n---\n\n') || 'Nothing written yet.\n', 200, {
    'content-type': 'text/markdown; charset=utf-8',
    'content-disposition': `attachment; filename="${user.handle}-writing.md"`,
  });
});

account.get('/account/admin', async (c) => {
  if (!c.env.ADMIN_BOOTSTRAP_TOKEN || !(await noAdminYet(c))) return c.redirect('/account');
  return page(c, { title: 'First administrator', section: 'account', noindex: true }, <ClaimAdminView />);
});
account.post('/account/admin', async (c) => {
  const user = c.get('user')!;
  const secret = c.env.ADMIN_BOOTSTRAP_TOKEN;
  if (!secret || !(await noAdminYet(c))) return c.redirect('/account', 303);
  const again = (error: string) => page(c, { title: 'First administrator', section: 'account', noindex: true, status: 422 }, <ClaimAdminView error={error} />);
  if (!(await allow(c.env.DB, `claim:${await clientKey(c)}`, RATES.adminClaim.limit, RATES.adminClaim.window))) return again(SLOW_DOWN);
  const { token } = await form(c);
  if (!(await safeEqual(token ?? '', secret)) || !(await claimAdmin(c.env.DB, user.id))) return again('That token is not right.');
  return c.redirect('/moderation', 303);
});
