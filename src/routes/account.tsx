import { Hono } from 'hono';
import { getAuthProvider } from '../auth';
import { checkHandle } from '../auth/local';
import { endAllSessions, endSession, startSession } from '../auth/sessions';
import { RATES } from '../config';
import type { App, Ctx } from '../context';
import { first } from '../db/core';
import { forkDoc, forks, junctionById } from '../db/junctions';
import { allow, ipKey, refund } from '../db/limits';
import { passageById, passagesByAuthor } from '../db/passages';
import { claimAdmin, deleteUser, personalData, updateProfile } from '../db/users';
import { requireUser, safeNext } from '../guards';
import { safeEqual } from '../lib/crypto';
import { envelope, forkToMarkdown, passageMeta, passageToMarkdown } from '../lib/export';
import { AccountView, ClaimAdminView, RecoverView, RecoveryCodeView, RegisterView, SignInView } from '../views/account';
import { page } from '../views/layout';

export const account = new Hono<App>();

const form = async (c: Ctx) => (await c.req.parseBody()) as Record<string, string | undefined>;
const clientKey = (c: Ctx) => ipKey(c.env.DB, c.req.header('cf-connecting-ip') ?? 'local');
const ctx = (c: Ctx) => ({ db: c.env.DB, env: c.env });
const SLOW_DOWN = 'Too many attempts. Please wait a quarter of an hour and try again.';

const signInPage = (c: Ctx, next: string, error?: string, handle?: string) =>
  page(c, { title: 'Sign in', section: 'account', noindex: true, status: error ? 422 : 200 }, <SignInView provider={getAuthProvider(c.env)} next={next} error={error} handle={handle} />);

account.get('/sign-in', (c) => {
  const next = safeNext(c.req.query('next'));
  return c.get('user') ? c.redirect(next) : signInPage(c, next);
});

account.post('/sign-in', async (c) => {
  const body = await form(c);
  const next = safeNext(body.next);
  const handle = (body.handle ?? '').trim().toLowerCase().replace(/^@/, '').slice(0, 24);
  const provider = getAuthProvider(c.env);
  if (!provider.signIn) return c.notFound();
  const { signInByIp, signInByHandle } = RATES;
  const byHandle = `signin:h:${handle}`;
  const permitted =
    (await allow(c.env.DB, `signin:ip:${await clientKey(c)}`, signInByIp.limit, signInByIp.window)) &&
    (await allow(c.env.DB, byHandle, signInByHandle.limit, signInByHandle.window));
  if (!permitted) return signInPage(c, next, SLOW_DOWN, handle);
  const result = await provider.signIn(ctx(c), { handle, password: body.password ?? '' });
  if (!result.ok) return signInPage(c, next, result.error, handle);
  await refund(c.env.DB, byHandle);
  await startSession(c, result.userId);
  return c.redirect(next, 303);
});

const registerPage = (c: Ctx, next: string, p: { error?: string; handle?: string; name?: string } = {}) =>
  page(c, { title: 'Create an account', section: 'account', noindex: true, status: p.error ? 422 : 200 }, <RegisterView next={next} {...p} />);

account.get('/register', (c) => {
  const next = safeNext(c.req.query('next'));
  return c.get('user') ? c.redirect(next) : registerPage(c, next);
});

account.post('/register', async (c) => {
  const body = await form(c);
  const next = safeNext(body.next);
  const handle = (body.handle ?? '').trim().toLowerCase();
  const name = (body.name ?? '').trim().slice(0, 60);
  const provider = getAuthProvider(c.env);
  if (!provider.register) return c.notFound();
  // The hidden field is invisible to people; anything that fills it in is a script.
  if (body.website) return registerPage(c, next, { error: 'That did not work. Please try again.', handle, name });
  const key = `register:${await clientKey(c)}`;
  if (!(await allow(c.env.DB, key, RATES.register.limit, RATES.register.window))) {
    return registerPage(c, next, { error: 'Too many accounts have been made from this connection today.', handle, name });
  }
  const result = await provider.register(ctx(c), { handle, name, password: body.password ?? '' });
  if (!result.ok) {
    await refund(c.env.DB, key);
    return registerPage(c, next, { error: result.error, handle, name });
  }
  await startSession(c, result.userId);
  if (!result.recoveryCode) return c.redirect(next, 303);
  c.header('cache-control', 'no-store');
  return page(c, { title: 'Your recovery code', section: 'account', noindex: true }, <RecoveryCodeView code={result.recoveryCode} next={next} fresh />);
});

account.get('/recover', (c) => page(c, { title: 'Use a recovery code', section: 'account', noindex: true }, <RecoverView />));
account.post('/recover', async (c) => {
  const body = await form(c);
  const handle = (body.handle ?? '').trim().toLowerCase();
  const provider = getAuthProvider(c.env);
  if (!provider.recover) return c.notFound();
  const again = (error: string) => page(c, { title: 'Use a recovery code', section: 'account', noindex: true, status: 422 }, <RecoverView error={error} handle={handle} />);
  const permitted =
    (await allow(c.env.DB, `recover:ip:${await clientKey(c)}`, RATES.recover.limit * 2, RATES.recover.window)) &&
    (await allow(c.env.DB, `recover:h:${handle}`, RATES.recover.limit, RATES.recover.window));
  if (!permitted) return again('Too many attempts. Please wait an hour and try again.');
  const result = await provider.recover(ctx(c), { handle, code: body.code ?? '', password: body.password ?? '' });
  if (!result.ok) return again(result.error);
  await startSession(c, result.userId);
  c.header('cache-control', 'no-store');
  return page(c, { title: 'Your new recovery code', section: 'account', noindex: true }, <RecoveryCodeView code={result.recoveryCode ?? ''} next="/library" fresh={false} />);
});

/** Redirect-based providers. Unused by the built-in one, but wired so an adapter can be dropped in. */
account.post('/auth/begin', (c) => {
  const provider = getAuthProvider(c.env);
  return provider.begin ? provider.begin(ctx(c), `${c.get('site').origin}/auth/callback`) : c.notFound();
});
account.get('/auth/callback', async (c) => {
  const provider = getAuthProvider(c.env);
  if (!provider.complete) return c.notFound();
  const result = await provider.complete(ctx(c), c.req.raw);
  if (!result.ok) return signInPage(c, '/library', result.error);
  await startSession(c, result.userId);
  return c.redirect('/library', 303);
});

account.post('/sign-out', async (c) => {
  const user = c.get('user');
  if (user && (await form(c)).everywhere) await endAllSessions(c.env.DB, user.id);
  await endSession(c);
  return c.redirect('/', 303);
});

const noAdminYet = async (c: Ctx) => !(await first(c.env.DB.prepare(`SELECT 1 FROM users WHERE role = 'admin'`)));

async function accountPage(c: Ctx, p: { error?: string; notice?: string } = {}) {
  const user = c.get('user')!;
  const canClaim = !!c.env.ADMIN_BOOTSTRAP_TOKEN && user.role !== 'admin' && (await noAdminYet(c));
  return page(
    c,
    { title: 'Your account', section: 'account', noindex: true, status: p.error ? 422 : 200 },
    <AccountView user={user} provider={getAuthProvider(c.env)} canClaim={canClaim} {...p} />,
  );
}
account.use('/account', requireUser);
account.use('/account/*', requireUser);
account.get('/account', (c) => accountPage(c, { notice: c.req.query('saved') !== undefined ? 'Saved.' : undefined }));

account.post('/account/profile', async (c) => {
  const body = await form(c);
  const user = c.get('user')!;
  const handle = (body.handle ?? '').trim().toLowerCase();
  const email = (body.email ?? '').trim().slice(0, 200) || null;
  const problem = handle === user.handle ? null : checkHandle(handle);
  if (problem) return accountPage(c, { error: problem });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return accountPage(c, { error: 'That email address does not look right.' });
  const ok = await updateProfile(c.env.DB, user.id, {
    handle,
    name: (body.name ?? '').trim().slice(0, 60) || handle,
    bio: (body.bio ?? '').trim().slice(0, 300),
    email,
  });
  return ok ? c.redirect('/account?saved', 303) : accountPage(c, { error: 'That handle is already taken.' });
});

account.post('/account/password', async (c) => {
  const body = await form(c);
  const user = c.get('user')!;
  const provider = getAuthProvider(c.env);
  if (!provider.changePassword) return c.notFound();
  const { limit, window } = RATES.signInByHandle;
  if (!(await allow(c.env.DB, `password:${user.id}`, limit, window))) return accountPage(c, { error: SLOW_DOWN });
  const result = await provider.changePassword(ctx(c), user.id, body.current ?? '', body.next ?? '');
  if (!result.ok) return accountPage(c, { error: result.error });
  // Every other session has been ended; this one is replaced.
  await startSession(c, user.id);
  return accountPage(c, { notice: 'Password changed. You have been signed out everywhere else.' });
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

account.post('/account/delete', async (c) => {
  const body = await form(c);
  const user = c.get('user')!;
  const provider = getAuthProvider(c.env);
  const { limit, window } = RATES.signInByHandle;
  if (!(await allow(c.env.DB, `password:${user.id}`, limit, window))) return accountPage(c, { error: SLOW_DOWN });
  if (provider.confirm && !(await provider.confirm(ctx(c), user.id, body.password ?? ''))) {
    return accountPage(c, { error: 'That password was not right, so nothing has been deleted.' });
  }
  await endSession(c);
  await deleteUser(c.env.DB, user.id, body.writing === 'keep');
  return c.redirect('/', 303);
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
