import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { deviceName } from '../src/auth/device';
import { hashRecoveryKey, newRecoveryKey, verifyRecoveryKey } from '../src/auth/recovery';
import { isSecure } from '../src/auth/sessions';
import { randomId, randomToken } from '../src/lib/crypto';
import { extractKey, formatKey, isKey, normaliseKey } from '../src/lib/recovery-key';
import { checkUsername } from '../src/lib/username';
import { Browser, count, makeAdmin, samplePassage } from './helpers';

const KEY = /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){7}$/;
const userId = (handle: string) => env.DB.prepare('SELECT id FROM users WHERE handle = ?').bind(handle).first<string>('id');
const session = (b: Browser) => b.jar.get('__Host-cl_session')!;
/** Makes everything about sessions look this much older. */
const age = (ms: number) =>
  env.DB.batch([
    env.DB.prepare('UPDATE sessions SET rotated_at = rotated_at - ?').bind(ms),
    env.DB.prepare('UPDATE retired_tokens SET retired_at = retired_at - ?').bind(ms),
  ]);
const MINUTE = 60_000;

describe('tokens and recovery keys', () => {
  it('makes long, distinct, URL-safe tokens', () => {
    const tokens = new Set(Array.from({ length: 200 }, () => randomToken()));
    expect(tokens.size).toBe(200);
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(randomId()).toHaveLength(14);
  });
  it('makes 32-character keys that read back however they are typed', () => {
    const keys = new Set(Array.from({ length: 200 }, newRecoveryKey));
    expect(keys.size).toBe(200);
    for (const key of keys) {
      expect(isKey(key)).toBe(true);
      expect(formatKey(key)).toMatch(KEY);
      expect(normaliseKey(formatKey(key).toLowerCase().replaceAll('-', ' '))).toBe(key);
      expect(extractKey(`Crossleaf recovery key\nUsername: Somebody\n\n${formatKey(key)}\n\nKeep this file private.`)).toBe(formatKey(key));
    }
    for (const bad of ['', 'A'.repeat(31), 'A'.repeat(33), `${'A'.repeat(31)}0`, `${'A'.repeat(31)}O`, `${'A'.repeat(31)}!`]) expect(isKey(bad)).toBe(false);
    expect(extractKey('nothing of the kind')).toBeNull();
  });
  it('stores a salted verifier, and lets a pepper be added later', async () => {
    const key = newRecoveryKey();
    const pepper = { RECOVERY_PEPPER: 'p'.repeat(40) };
    const [a, b, c] = await Promise.all([hashRecoveryKey({}, key), hashRecoveryKey({}, key), hashRecoveryKey(pepper, key)]);
    expect(a).not.toBe(b);
    expect(a + b + c).not.toContain(key);
    expect(await verifyRecoveryKey({}, formatKey(key).toLowerCase(), a)).toBe(true);
    expect(await verifyRecoveryKey(pepper, key, a)).toBe(true);
    expect(await verifyRecoveryKey(pepper, key, c)).toBe(true);
    expect(await verifyRecoveryKey({}, key, c)).toBe(false);
    expect(await verifyRecoveryKey({}, newRecoveryKey(), a)).toBe(false);
    expect(await verifyRecoveryKey({}, key)).toBe(false);
  });
});

describe('usernames', () => {
  it.each([
    ['EvrenPhoenix', 'ok'], ['abc', 'ok'], ['Modern', 'ok'], ['ab', 'too_short'], ['a'.repeat(21), 'too_long'], ['fine-name', 'invalid_chars'], ['two words', 'invalid_chars'],
    ['Zoë', 'invalid_chars'], ['раураl', 'invalid_chars'], ['Admin', 'reserved'], ['AdminTeam', 'reserved'], ['Crossleaf1', 'reserved'], ['Fernway', 'reserved'],
  ])('judges %s as %s', (name, code) => expect(checkUsername(name, 'Fernway').code).toBe(code));

  it('reports availability whatever the case, and stores nothing', async () => {
    const b = new Browser();
    await b.register('Ledger');
    const ask = async (name: string) => {
      const res = await b.get(`/api/auth/username-available?username=${encodeURIComponent(name)}`);
      expect(res.headers.get('cache-control')).toBe('no-store, private');
      return (await res.json()) as { available: boolean; code: string; message: string };
    };
    expect(await ask('LEDGER')).toMatchObject({ available: false, code: 'taken', message: 'Username already taken' });
    expect(await ask('Ledger2')).toMatchObject({ available: true, code: 'ok' });
    expect(await ask('')).toMatchObject({ available: false, code: 'too_short' });
  });
});

describe('registering', () => {
  it('keeps capitals, shows the recovery key once, stores only verifiers and sets a hardened cookie', async () => {
    const b = new Browser();
    const key = await b.register('EvrenPhoenix');
    expect(key).toMatch(KEY);
    const cookie = b.setCookies.find((c) => c.includes('cl_session'))!;
    expect(cookie).toMatch(/^__Host-cl_session=/);
    for (const flag of ['HttpOnly', 'SameSite=Lax', 'Secure', 'Path=/']) expect(cookie).toContain(flag);
    const page = await b.text('/account');
    expect(page).toContain('@EvrenPhoenix');
    expect(page).not.toContain(key);
    expect(page).toContain('You have not confirmed');
    await b.json('/api/me/recovery-key/confirm');
    expect(await b.text('/account')).not.toContain('You have not confirmed');

    const stored = JSON.stringify(await env.DB.batch(['sessions', 'recovery_keys', 'passkeys', 'users'].map((t) => env.DB.prepare(`SELECT * FROM ${t}`))));
    expect(stored).not.toContain(session(b));
    expect(stored).not.toContain(key);
    expect(stored).not.toContain(normaliseKey(key));
    expect(stored).not.toContain(b.ip);
  });
  it('works over plain HTTP on localhost, and only there', async () => {
    const b = new Browser({}, 'http://localhost:8787');
    await b.register('local');
    const cookie = b.setCookies.find((c) => c.includes('cl_session'))!;
    expect(cookie).toMatch(/^cl_session=/);
    expect(cookie).not.toContain('Secure');
    expect((await b.get('/account')).status).toBe(200);
    expect(isSecure('https://example.test', 'http://localhost:8787/')).toBe(false);
    expect(isSecure('https://example.test', 'http://example.test/')).toBe(true);
  });
  it('refuses reserved, malformed and taken usernames', async () => {
    const b = new Browser();
    for (const [username, status] of [['admin', 400], ['No Good!', 400], ['record-office', 400], ['ab', 400]] as const) {
      expect((await b.json('/api/auth/register/start', { username })).status).toBe(status);
    }
    await b.register('Taken');
    expect((await new Browser().json('/api/auth/register/start', { username: 'tAKEN' })).status).toBe(409);
  });
  it('holds no username until the passkey exists, and settles a race', async () => {
    const [a, b] = [new Browser(), new Browser()];
    const start = async (x: Browser) => (await x.json<{ challengeId: string; options: never }>('/api/auth/register/start', { username: 'Contested' })).body;
    const [first, second] = [await start(a), await start(b)];
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE is_seed = 0')).toBe(0);
    const finish = async (x: Browser, s: typeof first) => (await x.json('/api/auth/register/finish', { challengeId: s.challengeId, response: await x.device.create(s.options) })).status;
    expect((await Promise.all([finish(a, first), finish(b, second)])).toSorted()).toEqual([201, 409]);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE is_seed = 0')).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM sessions')).toBe(1);
  });
  it.each([['another site', { origin: 'https://evil.test' }], ['another hostname', { rpId: 'evil.test' }], ['nobody verified', { verified: false }]])(
    'refuses a passkey made for %s',
    async (_, tamper) => {
      const b = new Browser();
      expect((await b.ceremony('create', '/api/auth/register', { username: 'Fake' }, {}, tamper)).status).toBe(401);
      expect(await count('SELECT COUNT(*) AS n FROM users WHERE is_seed = 0')).toBe(0);
      expect(b.jar.size).toBe(0);
    },
  );
  it('answers nonsense politely', async () => {
    const b = new Browser();
    for (const body of [null, {}, { challengeId: 'x' }, { challengeId: 'a'.repeat(24), response: { id: 'a', rawId: 'a', type: 'public-key', response: {} } }]) {
      expect([400, 401]).toContain((await b.json('/api/auth/register/finish', body)).status);
    }
  });
});

describe('signing in', () => {
  it('needs no username, and sends people only to this site', async () => {
    const b = new Browser();
    await b.register('Returning');
    await b.post('/sign-out');
    expect((await b.get('/account')).status).toBe(303);
    const { body } = await b.json<{ options: { allowCredentials?: unknown[] } }>('/api/auth/login/start');
    expect(body.options.allowCredentials ?? []).toHaveLength(0);
    for (const [next, to] of [['/studio?x=1', '/studio?x=1'], ['https://evil.test', '/library'], ['//evil.test', '/library'], ['/\\evil.test', '/library'], ['javascript:alert(1)', '/library']]) {
      expect((await b.signIn({ next })).body.next).toBe(to);
    }
    expect((await b.get('/account')).status).toBe(200);
    // Each sign-in replaced the session before it.
    expect(await count('SELECT COUNT(*) AS n FROM sessions')).toBe(1);
  });
  it.each([['another site', { origin: 'https://evil.test' }], ['another hostname', { rpId: 'evil.test' }], ['nobody verified', { verified: false }], ['a copied passkey', { counter: 1 }]])(
    'refuses an answer from %s',
    async (_, tamper) => {
      const b = new Browser();
      await b.register('Guarded');
      await b.signIn();
      await b.signIn();
      await b.post('/sign-out');
      expect((await b.signIn({}, tamper)).status).toBe(401);
      expect((await b.get('/account')).status).toBe(303);
    },
  );
  it('uses each challenge once, for its own purpose, within five minutes', async () => {
    const b = new Browser();
    await b.register('Careful');
    const start = async () => (await b.json<{ challengeId: string; options: never }>('/api/auth/login/start')).body;
    const one = await start();
    const answer = { challengeId: one.challengeId, response: await b.device.get(one.options) };
    expect((await b.json('/api/me/reauth/finish', { ...answer, scope: 'delete_account' })).status).toBe(401);
    expect((await b.json('/api/auth/login/finish', answer)).status).toBe(200);
    expect((await b.json('/api/auth/login/finish', answer)).status).toBe(401);
    const late = await start();
    await env.DB.prepare('UPDATE auth_challenges SET expires_at = expires_at - ?').bind(5 * MINUTE).run();
    expect((await b.json('/api/auth/login/finish', { challengeId: late.challengeId, response: await b.device.get(late.options) })).status).toBe(401);
  });
  it('slows down an address that keeps trying', async () => {
    const b = new Browser();
    const statuses = [];
    for (let i = 0; i < 22; i++) statuses.push((await b.json('/api/auth/login/start')).status);
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('recovering an account', () => {
  it('replaces the passkeys, the key and every session', async () => {
    const b = new Browser();
    const key = await b.register('Forgetful');
    const id = await userId('Forgetful');
    const other = new Browser();
    const { status, body } = await other.recover(' forgetful ', key.toLowerCase().replaceAll('-', ' '));
    expect(status).toBe(200);
    expect(body.recoveryKey).toMatch(KEY);
    expect(body.recoveryKey).not.toBe(key);
    expect(await userId('Forgetful')).toBe(id);
    expect((await other.get('/account')).status).toBe(200);
    expect((await b.get('/account')).status).toBe(303);
    expect((await b.signIn()).status).toBe(401);
    expect((await new Browser().recover('Forgetful', key)).status).toBe(401);
    expect((await other.signIn()).status).toBe(200);
    expect((await new Browser().recover('Forgetful', body.recoveryKey)).status).toBe(200);
  });
  it('changes nothing if it is abandoned, or if the new passkey is no good', async () => {
    const b = new Browser();
    const key = await b.register('Paused');
    const other = new Browser();
    expect((await other.json('/api/auth/recover/start', { username: 'Paused', recoveryKey: key })).status).toBe(200);
    expect((await other.ceremony('create', '/api/auth/recover', { username: 'Paused', recoveryKey: key }, {}, { verified: false })).status).toBe(401);
    expect((await b.get('/account')).status).toBe(200);
    expect((await b.signIn()).status).toBe(200);
    expect((await other.recover('Paused', key)).status).toBe(200);
  });
  it('lets only one of two simultaneous attempts succeed', async () => {
    const key = await new Browser().register('Raced');
    const tries = [new Browser(), new Browser()];
    const starts: { challengeId: string; options: never }[] = [];
    for (const t of tries) starts.push((await t.json<{ challengeId: string; options: never }>('/api/auth/recover/start', { username: 'Raced', recoveryKey: key })).body);
    const statuses = await Promise.all(tries.map(async (t, i) => (await t.json('/api/auth/recover/finish', { challengeId: starts[i]!.challengeId, response: await t.device.create(starts[i]!.options) })).status));
    expect(statuses.toSorted()).toEqual([200, 401]);
    for (const table of ['passkeys', 'sessions']) expect(await count(`SELECT COUNT(*) AS n FROM ${table}`)).toBe(1);
    expect(await count(`SELECT COUNT(*) AS n FROM recovery_keys WHERE status = 'active'`)).toBe(1);
  });
  it('gives the same answer for an unknown username, and locks after five wrong keys', async () => {
    const key = await new Browser().register('Locked');
    const b = new Browser();
    const attempt = async (username: string, k = formatKey(newRecoveryKey())) => b.json('/api/auth/recover/start', { username, recoveryKey: k });
    const nobody = await attempt('Nobody');
    const wrong = await attempt('Locked');
    expect(wrong).toEqual(nobody);
    expect(wrong.status).toBe(401);
    for (let i = 0; i < 3; i++) expect((await attempt('Locked')).status).toBe(401);
    expect((await attempt('Locked')).status).toBe(429);
    const locked = await attempt('Locked', key);
    expect(locked.status).toBe(429);
    expect(locked.body.message).toContain('15 minutes');
    await env.DB.prepare('UPDATE users SET recovery_locked_until = recovery_locked_until - ?').bind(16 * MINUTE).run();
    expect((await attempt('Locked')).status).toBe(401);
    expect((await b.recover('Locked', key)).status).toBe(200);
    expect(await count('SELECT recovery_failures AS n FROM users WHERE handle = ?', 'Locked')).toBe(0);
  });
});

describe('managing an account', () => {
  it('asks for a fresh passkey check, good for one action of one kind', async () => {
    const b = new Browser();
    await b.register('Steady');
    expect((await b.json('/api/me/username', { username: 'Changed' })).status).toBe(400);
    expect((await b.json('/api/me/username', { username: 'Changed', reauthToken: randomToken() })).status).toBe(401);
    expect((await b.json('/api/me/username', { username: 'Changed', reauthToken: await b.confirm('add_passkey') })).status).toBe(401);
    const reauthToken = await b.confirm('change_username');
    expect((await b.json('/api/me/username', { username: 'Changed', reauthToken })).status).toBe(200);
    expect((await b.json('/api/me/username', { username: 'Again', reauthToken })).status).toBe(401);
    const late = await b.confirm('change_username');
    await env.DB.prepare('UPDATE reauth_grants SET expires_at = expires_at - ?').bind(5 * MINUTE).run();
    expect((await b.json('/api/me/username', { username: 'Again', reauthToken: late })).status).toBe(401);
    expect((await new Browser().json('/api/me/reauth/start')).status).toBe(401);
  });
  it('will not take somebody else’s passkey or grant', async () => {
    const [a, b] = [new Browser(), new Browser()];
    await a.register('Alpha');
    await b.register('Bravo');
    const { body } = await a.json<{ challengeId: string; options: { challenge: string; rpId: string } }>('/api/me/reauth/start');
    const response = await b.device.get({ challenge: body.options.challenge, rpId: body.options.rpId });
    expect((await a.json('/api/me/reauth/finish', { challengeId: body.challengeId, scope: 'delete_account', response })).status).toBe(403);
    const stolen = await a.confirm('change_username');
    expect((await b.json('/api/me/username', { username: 'Charlie', reauthToken: stolen })).status).toBe(401);
  });
  it('changes a username without changing the account behind it', async () => {
    const [a, b] = [new Browser(), new Browser()];
    await a.register('Before');
    await b.register('Occupied');
    const id = await userId('Before');
    const rename = async (username: string) => (await a.json('/api/me/username', { username, reauthToken: await a.confirm('change_username') })).status;
    expect(await rename('OCCUPIED')).toBe(409);
    expect(await rename('admin')).toBe(400);
    expect(await rename('BEFORE')).toBe(200);
    expect(await rename('After')).toBe(200);
    expect(await userId('After')).toBe(id);
    expect(await userId('Before')).toBeNull();
    expect(await a.text('/account')).toContain('value="After"');
  });
  it('adds and removes passkeys, but never the last', async () => {
    const b = new Browser();
    await b.register('Collector');
    const ids = async () => (await env.DB.prepare('SELECT id FROM passkeys ORDER BY created_at, id').all<{ id: string }>()).results.map((r) => r.id);
    const [only] = await ids();
    const remove = async (id: string) => (await b.json('/api/me/passkeys/remove', { id, reauthToken: await b.confirm('remove_passkey') })).status;
    expect(await remove(only!)).toBe(409);
    expect((await b.ceremony('create', '/api/me/passkeys', { reauthToken: await b.confirm('add_passkey') })).status).toBe(200);
    expect(await ids()).toHaveLength(2);
    expect(await remove('pk_not_there')).toBe(404);
    expect(await remove(only!)).toBe(200);
    expect(await ids()).toHaveLength(1);
    expect((await b.signIn()).status).toBe(200);
  });
  it('replaces the recovery key on request', async () => {
    const b = new Browser();
    const old = await b.register('Tidy');
    const { body } = await b.json<{ recoveryKey: string }>('/api/me/recovery-key/regenerate', { reauthToken: await b.confirm('regenerate_recovery_key') });
    expect(body.recoveryKey).toMatch(KEY);
    expect((await new Browser().recover('Tidy', old)).status).toBe(401);
    expect((await new Browser().recover('Tidy', body.recoveryKey)).status).toBe(200);
  });
  it('exports personal data and deletes the account with everything in it', async () => {
    const b = new Browser();
    await b.register('Leaver');
    await b.choose('the-listening-stick', 1, 'ls-1-a');
    await b.post('/library/save', { type: 'passage', id: 'ps_seed_listening' });
    const data = (await (await b.get('/account/export.json')).json()) as { format: string; content: Record<string, unknown[]> };
    expect(data.format).toBe('crossleaf-export');
    for (const held of ['firstChoices', 'walks', 'saved', 'sessions', 'passkeys', 'recoveryKeys']) expect(data.content[held]).toHaveLength(1);
    expect(JSON.stringify(data)).not.toMatch(/token_hash|key_hash|public_key|credential_id/i);

    expect((await b.json('/api/me/delete', { keepWriting: false, reauthToken: randomToken() })).status).toBe(401);
    expect((await b.json('/api/me/delete', { keepWriting: false, reauthToken: await b.confirm('delete_account') })).status).toBe(200);
    expect(b.jar.size).toBe(0);
    for (const [table, where] of [['users', 'is_seed = 0'], ['passkeys', '1'], ['recovery_keys', '1'], ['reauth_grants', '1'], ['sessions', '1'], ['bookmarks', '1'], ['first_picks', '1'], ['runs', '1']]) {
      expect(await count(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)).toBe(0);
    }
    expect(await count(`SELECT n FROM choice_stats WHERE choice_id = 'ls-1-a'`)).toBe(0);
    expect((await b.signIn()).status).toBe(401);
  });
  it('has dropped every password route', async () => {
    const b = new Browser();
    await b.register('Modern');
    for (const path of ['/sign-in', '/register', '/recover', '/account/password', '/account/delete', '/auth/begin']) expect((await b.post(path)).status).toBe(404);
  });
});

describe('sessions', () => {
  it('names the device, keeps no address, and ends the others at once', async () => {
    const a = new Browser();
    await a.register('Roamer');
    const [phone, tablet] = [a.sibling(), a.sibling()];
    await phone.signIn();
    await tablet.signIn();
    expect((await a.text('/account')).match(/action="\/account\/sessions\/end"><input type="hidden" name="csrf"[^>]*><input/g)).toHaveLength(2);
    const target = await env.DB.prepare('SELECT id FROM sessions ORDER BY created_at DESC, rowid DESC').first<string>('id');
    await a.post('/account/sessions/end', { id: target! });
    expect([(await phone.get('/account')).status, (await tablet.get('/account')).status].toSorted()).toEqual([200, 303]);
    await a.post('/account/sessions/end');
    expect([(await phone.get('/account')).status, (await tablet.get('/account')).status, (await a.get('/account')).status]).toEqual([303, 303, 200]);
  });
  it('cannot end somebody else’s', async () => {
    const [a, b] = [new Browser(), new Browser()];
    await a.register('Alpha');
    await b.register('Bravo');
    const id = await env.DB.prepare('SELECT id FROM sessions WHERE user_id = ?').bind(await userId('Bravo')).first<string>('id');
    await a.post('/account/sessions/end', { id: id! });
    expect((await b.get('/account')).status).toBe(200);
  });
  it('replaces the token as it ages, and lets requests already on their way through', async () => {
    const b = new Browser();
    await b.register('Walker');
    const first = session(b);
    await b.get('/account');
    expect(session(b)).toBe(first);
    await age(16 * MINUTE);
    await b.get('/account');
    const second = session(b);
    expect(second).not.toBe(first);

    const straggler = b.sibling();
    straggler.jar.set('__Host-cl_session', first);
    expect((await straggler.get('/account')).status).toBe(200);
    expect(session(straggler)).toBe(first);
    await b.get('/account');
    expect(session(b)).toBe(second);
  });
  it('copes with several requests at the moment of change', async () => {
    const b = new Browser();
    await b.register('Busy');
    await age(16 * MINUTE);
    const old = session(b);
    const tabs = Array.from({ length: 4 }, () => {
      const t = b.sibling();
      t.jar.set('__Host-cl_session', old);
      return t;
    });
    expect((await Promise.all(tabs.map((t) => t.get('/account')))).every((r) => r.status === 200)).toBe(true);
    expect(tabs.filter((t) => session(t) !== old)).toHaveLength(1);
    expect(await count('SELECT COUNT(*) AS n FROM sessions')).toBe(1);
  });
  it('ends the session when a used token comes back', async () => {
    const b = new Browser();
    await b.register('Robbed');
    const stolen = session(b);
    await age(16 * MINUTE);
    await b.get('/account');
    await b.get('/account');
    await age(2 * MINUTE);
    const thief = new Browser();
    thief.jar.set('__Host-cl_session', stolen);
    expect((await thief.get('/account')).status).toBe(303);
    expect((await b.get('/account')).status).toBe(303);
    expect((await b.signIn()).status).toBe(200);
  });
  it('forgives a reply that never arrived, for a day', async () => {
    const b = new Browser();
    await b.register('Tunnel');
    const lose = async () => {
      const held = session(b);
      const res = await b.get('/account');
      b.jar.set('__Host-cl_session', held);
      return res.status;
    };
    await age(16 * MINUTE);
    expect(await lose()).toBe(200);
    await age(2 * MINUTE);
    expect(await lose()).toBe(200);
    await age(2 * MINUTE);
    const held = session(b);
    expect((await b.get('/account')).status).toBe(200);
    expect(session(b)).not.toBe(held);
    expect((await b.get('/account')).status).toBe(200);

    await age(16 * MINUTE);
    expect(await lose()).toBe(200);
    await age(25 * 60 * MINUTE);
    expect((await b.get('/account')).status).toBe(303);
  });
  it('recognises common browsers', () => {
    const ua = (s: string) => deviceName(`Mozilla/5.0 (${s}`);
    expect(ua('iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Version/19.1 Mobile/15E148 Safari/604.1')).toBe('Safari on iPhone');
    expect(ua('Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0')).toBe('Edge on Windows');
    expect(ua('Linux; Android 16) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36')).toBe('Chrome on Android');
    expect(ua('X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0')).toBe('Firefox on Linux');
    expect(deviceName('<script>')).toBe('Unknown device');
  });
});

describe('CSRF and headers', () => {
  it.each([['a foreign origin', 'https://evil.test'], ['a null origin', 'null'], ['no origin at all', null]])('refuses a form from %s', async (_, origin) => {
    const b = new Browser();
    const res = await b.post('/prefs', { theme: 'ink' }, { origin });
    expect(res.status).toBe(403);
    expect((await b.send('/api/auth/register/start', { method: 'POST', body: '{"username":"victim"}', origin })).status).toBe(403);
  });
  it('accepts Sec-Fetch-Site when a browser leaves Origin out', async () => {
    const b = new Browser();
    const res = await b.post('/prefs', { theme: 'ink' }, { origin: null, headers: { 'sec-fetch-site': 'same-origin' } });
    expect(res.status).toBeLessThan(400);
    expect((await b.post('/prefs', { theme: 'ink' }, { origin: null, headers: { 'sec-fetch-site': 'same-site' } })).status).toBe(403);
  });
  it('covers the JSON routes too', async () => {
    const b = new Browser();
    await b.register('jsonist');
    expect((await b.send('/api/passages/x', { method: 'PUT', body: '{}', origin: 'https://evil.test' })).status).toBe(403);
  });
  it('sends a strict policy with every page', async () => {
    const h = (await new Browser().get('/')).headers;
    const csp = h.get('content-security-policy')!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain('unsafe');
    expect(h.get('x-content-type-options')).toBe('nosniff');
    expect(h.get('cache-control')).toContain('private');
  });
});

describe('base URL', () => {
  it('follows the request until APP_BASE_URL is set, then uses that everywhere', async () => {
    const plain = new Browser({}, 'https://first.test');
    expect(await plain.text('/sitemap.xml')).toContain('https://first.test/p/the-listening-stick');
    const custom = new Browser({ APP_BASE_URL: 'https://second.test/', APP_NAME: 'Fernway' }, 'https://first.test');
    for (const path of ['/sitemap.xml', '/robots.txt', '/feed.xml', '/p/the-listening-stick']) {
      const body = await custom.text(path);
      expect(body).toContain('https://second.test');
      expect(body).not.toContain('https://first.test');
    }
    expect(await custom.text('/')).toContain('Fernway');
    const res = await custom.post('/prefs', { theme: 'ink' }, { origin: 'https://second.test' });
    expect(res.status).toBeLessThan(400);
    // Passkeys belong to one hostname, so signing in happens there.
    expect((await custom.get('/sign-in?next=/studio')).headers.get('location')).toBe('https://second.test/sign-in?next=/studio');
    const home = new Browser({ APP_BASE_URL: 'https://second.test/' }, 'https://second.test');
    expect((await home.get('/register')).status).toBe(200);
    await home.register('Settled');
  });
});

describe('first administrator', () => {
  const token = 'a-long-random-bootstrap-token';
  it('can be claimed once with the secret, and never without it', async () => {
    const without = new Browser();
    await without.register('hopeful');
    expect((await without.post('/account/admin', { token: '' })).headers.get('location')).toBe('/account');

    const b = new Browser({ ADMIN_BOOTSTRAP_TOKEN: token });
    await b.register('keeper');
    expect((await b.post('/account/admin', { token: 'guess' })).status).toBe(422);
    expect((await b.get('/moderation')).status).toBe(403);
    expect((await b.post('/account/admin', { token })).headers.get('location')).toBe('/moderation');
    expect((await b.get('/moderation')).status).toBe(200);

    const late = new Browser({ ADMIN_BOOTSTRAP_TOKEN: token });
    await late.register('latecomer');
    expect((await late.post('/account/admin', { token })).headers.get('location')).toBe('/account');
    expect(await count(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin'`)).toBe(1);
  });
});

describe('ownership', () => {
  it('stops one author reading or writing another’s drafts', async () => {
    const [a, b] = [new Browser(), new Browser()];
    await a.register('AuthorA');
    await b.register('AuthorB');
    const id = (await a.post('/studio/passage', { title: 'Private draft' })).headers.get('location')!.split('/').at(-1)!;
    expect((await a.put(`/api/passages/${id}`, samplePassage('own'))).status).toBe(200);
    const slug = (await env.DB.prepare('SELECT slug FROM passages WHERE id = ?').bind(id).first<string>('slug'))!;
    for (const path of [`/studio/passage/${id}`, `/studio/passage/${id}/export.json`, `/p/${slug}`, '/j/jn_own_1']) expect((await b.get(path)).status).toBe(404);
    expect((await b.put(`/api/passages/${id}`, samplePassage('own'))).status).toBe(404);

    // Proposing somebody else's IDs inside a document of one's own is refused as well.
    const mine = (await b.post('/studio/passage', { title: 'Mine' })).headers.get('location')!.split('/').at(-1)!;
    expect((await b.put(`/api/passages/${mine}`, samplePassage('own'))).status).toBe(409);
    const theft = samplePassage('new');
    theft.junctions[0]!.choices[0]!.id = 'ls-1-a';
    expect((await b.put(`/api/passages/${mine}`, theft)).status).toBe(409);
  });
  it('keeps suspended accounts out at once', async () => {
    const b = new Browser();
    const key = await b.register('troubled');
    const admin = new Browser();
    await admin.register('keeper');
    await makeAdmin('keeper');
    const id = await env.DB.prepare(`SELECT id FROM users WHERE handle = 'troubled'`).first<string>('id');
    await admin.post(`/moderation/user/${id}`, { standing: 'suspended' });
    expect((await b.get('/account')).status).toBe(303);
    const again = await b.signIn();
    expect(again.status).toBe(403);
    expect(again.body.message).toContain('suspended');
    expect((await b.recover('troubled', key)).status).toBe(403);
  });
});
