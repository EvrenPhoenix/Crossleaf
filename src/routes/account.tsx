import { Hono, type MiddlewareHandler } from 'hono';
import { getAuthProvider } from '../auth';
import { endOtherSessions, endSession, renewSession, sessionsOf } from '../auth/sessions';
import { RATES } from '../config';
import type { App, Ctx } from '../context';
import { first } from '../db/core';
import { forkDoc, forks, junctionById } from '../db/junctions';
import { ledger } from '../db/ledger';
import { passageById, passagesByAuthor } from '../db/passages';
import { claimAdmin, personalData, updateProfile } from '../db/users';
import { addressKey, limited, requireUser, safeNext, spend } from '../guards';
import { safeEqual } from '../lib/crypto';
import { envelope, forkToMarkdown, passageMeta, passageToMarkdown } from '../lib/export';
import { line, readForm } from '../lib/form';
import { AccountView, ClaimAdminView, RecoverView, RegisterView, SignInView } from '../views/account';
import { page } from '../views/layout';
import { authContext, passkeyOrigin } from './auth';

export const account = new Hono<App>();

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
  await readForm(c, {});
  await endSession(c);
  return c.redirect('/', 303);
});

const noAdminYet = async (c: Ctx) => !(await first(c.env.DB.prepare(`SELECT 1 FROM users WHERE role = 'admin'`)));

const NOTICES: Record<string, string> = {
  saved: 'Saved.',
  renamed: 'Username changed.',
  added: 'New passkey added.',
  removed: 'Passkey removed.',
  ended: 'We signed that browser out.',
};
async function accountPage(c: Ctx, p: { error?: string; notice?: string } = {}) {
  const user = c.get('user')!;
  const provider = getAuthProvider(c.env);
  const ctx = authContext(c);
  const [canClaim, passkeys, recoveryKey, sessions, mine] = await Promise.all([
    !!c.env.ADMIN_BOOTSTRAP_TOKEN && user.role !== 'admin' && noAdminYet(c),
    provider.passkeys.list(ctx, user.id),
    provider.recoveryKey.status(ctx, user.id),
    sessionsOf(c.env.DB, user.id),
    ledger(c.env.DB, `u:${user.id}`),
  ]);
  return page(
    c,
    { title: 'Your account', section: 'account', noindex: true, script: 'auth', status: p.error ? 422 : 200 },
    <AccountView user={user} passkeys={passkeys} recoveryKey={recoveryKey} sessions={sessions} sessionId={c.get('sessionId')!} canClaim={canClaim} ledger={mine} {...p} />,
  );
}
account.use('/account', requireUser);
account.use('/account/*', requireUser);
account.use('/account/:file{export\\.(?:json|md)}', limited('RL_USERNAME'));
account.get('/account', (c) => accountPage(c, { notice: NOTICES[c.req.query('done') ?? ''] }));

account.post('/account/profile', async (c) => {
  const body = await readForm(c, { name: line(60), bio: line(300), email: line(200) });
  const user = c.get('user')!;
  const email = body.email.trim() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return accountPage(c, { error: 'Please check the email address. It does not look right.' });
  await updateProfile(c.env.DB, user.id, { name: body.name.trim() || user.handle, bio: body.bio.trim(), email });
  return c.redirect('/account?done=saved', 303);
});

account.post('/account/sessions/end', async (c) => {
  const { id } = await readForm(c, { id: line(64) });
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
  return c.body(parts.join('\n---\n\n') || 'You have not written anything yet.\n', 200, {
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
  const refused = await spend(c, `claim:${await addressKey(c)}`, RATES.adminClaim, 'Too many attempts. Please wait and try again later.');
  if (refused) return refused;
  const { token } = await readForm(c, { token: line(200) });
  if (!(await safeEqual(token, secret)) || !(await claimAdmin(c.env.DB, user.id))) return again('That token is not right.');
  // New powers, new token. Any other browser signed in to this account has to sign in again.
  await endOtherSessions(c.env.DB, user.id, c.get('sessionId')!);
  await renewSession(c);
  return c.redirect('/moderation', 303);
});
