import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { Hono } from 'hono';
import { z } from 'zod';
import { getAuthProvider } from '../auth';
import { deviceName } from '../auth/device';
import { type AuthContext, AuthError, SCOPES } from '../auth/provider';
import { endSession, newSession, renewSession } from '../auth/sessions';
import { RATES } from '../config';
import type { App, Ctx } from '../context';
import { csrfToken } from '../csrf';
import { allow, refund } from '../db/limits';
import { deleteUser } from '../db/users';
import { addressKey, limited, requireUser, safeNext, untilNext } from '../guards';

/**
 * The passkey ceremonies, as JSON. The paths and the start and finish pattern follow Rank Zero's API; the reply
 * sets a cookie instead of handing out tokens. Everything that changes an account needs a fresh passkey check.
 */
export const auth = new Hono<App>();

const isLocal = (hostname: string) => hostname === 'localhost' || hostname.endsWith('.localhost');
/** Passkeys belong to one hostname: the site's own, or localhost for a developer. */
export function passkeyOrigin(c: Ctx): string {
  const here = new URL(c.req.url);
  return isLocal(here.hostname) ? here.origin : c.get('site').origin;
}
export const authContext = (c: Ctx): AuthContext => ({
  db: c.env.DB,
  env: c.env,
  site: { name: c.get('site').name, origin: passkeyOrigin(c) },
  device: deviceName(c.req.header('user-agent')),
});

const username = z.string().min(1).max(40);
const id = z.string().min(8).max(64);
const reauthToken = z.string().min(20).max(200);
const credential = z.strictObject({
  id: z.string().min(1).max(2048),
  rawId: z.string().min(1).max(2048),
  type: z.literal('public-key'),
  response: z.record(z.string(), z.unknown()),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
  authenticatorAttachment: z.string().max(40).nullish(),
});
const answer = z.strictObject({ challengeId: id, response: credential });

async function body<T extends z.ZodType>(c: Ctx, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new AuthError(400, 'Something was missing from that request. Please try again.');
  return parsed.data;
}
// The library checks every field of a credential, and anything wrong in one is refused.
const created = (b: z.infer<typeof answer>) => ({ challengeId: b.challengeId, response: b.response as unknown as RegistrationResponseJSON });
const asserted = (b: z.infer<typeof answer>) => ({ challengeId: b.challengeId, response: b.response as unknown as AuthenticationResponseJSON });

auth.use('/api/me/*', requireUser);

auth.get('/api/auth/username-available', limited('RL_USERNAME'), async (c) => {
  const name = (c.req.query('username') ?? '').slice(0, 40);
  const { code, message } = await getAuthProvider(c.env).checkUsername(authContext(c), name);
  return c.json({ ok: true, username: name, available: code === 'ok', code, message });
});

for (const path of ['register', 'login', 'recover'] as const) auth.use(`/api/auth/${path}/*`, limited('RL_AUTH'));
for (const path of ['reauth/*', 'username', 'passkeys/*', 'recovery-key/regenerate', 'delete'] as const) auth.use(`/api/me/${path}`, limited('RL_AUTH'));

auth.post('/api/auth/register/start', async (c) => c.json(await getAuthProvider(c.env).register.start(authContext(c), await body(c, z.strictObject({ username })))));
auth.post('/api/auth/register/finish', async (c) => {
  const input = await body(c, answer);
  const { limit, window } = RATES.register;
  const key = `register:${await addressKey(c)}`;
  if (!(await allow(c.env.DB, key, limit, window))) throw new AuthError(429, 'People have made too many accounts from this connection today. Please try again tomorrow.', untilNext(window));
  const session = await newSession(c);
  try {
    const { userId, recoveryKey } = await getAuthProvider(c.env).register.finish(authContext(c), created(input), session.insert);
    await session.open(userId);
    return c.json({ ok: true, recoveryKey, csrf: await csrfToken(c, session.id) }, 201);
  } catch (e) {
    await refund(c.env.DB, key);
    throw e;
  }
});

auth.post('/api/auth/login/start', async (c) => c.json(await getAuthProvider(c.env).signIn.start(authContext(c))));
auth.post('/api/auth/login/finish', async (c) => {
  const input = await body(c, answer.extend({ next: z.string().max(2000).optional() }));
  const session = await newSession(c);
  const { userId } = await getAuthProvider(c.env).signIn.finish(authContext(c), asserted(input), session.insert);
  await session.open(userId);
  return c.json({ ok: true, next: safeNext(input.next), csrf: await csrfToken(c, session.id) });
});

auth.post('/api/auth/recover/start', async (c) =>
  c.json(await getAuthProvider(c.env).recover.start(authContext(c), await body(c, z.strictObject({ username, recoveryKey: z.string().min(1).max(120) })))),
);
auth.post('/api/auth/recover/finish', async (c) => {
  const input = await body(c, answer);
  const session = await newSession(c);
  const { userId, recoveryKey } = await getAuthProvider(c.env).recover.finish(authContext(c), created(input), session.insert);
  await session.open(userId);
  return c.json({ ok: true, recoveryKey, csrf: await csrfToken(c, session.id) });
});

const me = (c: Ctx) => c.get('user')!.id;

auth.post('/api/me/reauth/start', async (c) => c.json(await getAuthProvider(c.env).confirm.start(authContext(c), me(c))));
auth.post('/api/me/reauth/finish', async (c) => {
  const input = await body(c, answer.extend({ scope: z.enum(SCOPES) }));
  return c.json({ ok: true, ...(await getAuthProvider(c.env).confirm.finish(authContext(c), me(c), input.scope, asserted(input))) });
});

auth.post('/api/me/username', async (c) => {
  const input = await body(c, z.strictObject({ username, reauthToken }));
  await getAuthProvider(c.env).changeUsername(authContext(c), me(c), input.username, input.reauthToken);
  return c.json({ ok: true });
});
auth.post('/api/me/passkeys/start', async (c) =>
  c.json(await getAuthProvider(c.env).passkeys.startAdd(authContext(c), me(c), (await body(c, z.strictObject({ reauthToken }))).reauthToken)),
);
auth.post('/api/me/passkeys/finish', async (c) => {
  await getAuthProvider(c.env).passkeys.finishAdd(authContext(c), me(c), created(await body(c, answer)));
  await renewSession(c);
  return c.json({ ok: true });
});
auth.post('/api/me/passkeys/remove', async (c) => {
  const input = await body(c, z.strictObject({ id, reauthToken }));
  await getAuthProvider(c.env).passkeys.remove(authContext(c), me(c), input.id, input.reauthToken);
  await renewSession(c);
  return c.json({ ok: true });
});
auth.post('/api/me/recovery-key/confirm', async (c) => {
  await getAuthProvider(c.env).recoveryKey.confirmSaved(authContext(c), me(c));
  return c.json({ ok: true });
});
auth.post('/api/me/recovery-key/regenerate', async (c) => {
  const input = await body(c, z.strictObject({ reauthToken }));
  const recoveryKey = await getAuthProvider(c.env).recoveryKey.regenerate(authContext(c), me(c), input.reauthToken);
  await renewSession(c);
  return c.json({ ok: true, recoveryKey });
});
auth.post('/api/me/delete', async (c) => {
  const input = await body(c, z.strictObject({ reauthToken, keepWriting: z.boolean() }));
  await getAuthProvider(c.env).confirm.spend(authContext(c), me(c), 'delete_account', input.reauthToken);
  const userId = me(c);
  await endSession(c);
  await deleteUser(c.env.DB, userId, input.keepWriting);
  return c.json({ ok: true });
});
