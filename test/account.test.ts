import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { getAuthProvider } from '../src/auth';
import { isSecure } from '../src/auth/sessions';
import { hashPassword, randomId, randomToken, verifyPassword } from '../src/lib/crypto';
import { Browser, count, makeAdmin, ORIGIN, PASSWORD, samplePassage } from './helpers';

describe('tokens and passwords', () => {
  it('makes long, distinct, URL-safe tokens', () => {
    const tokens = new Set(Array.from({ length: 200 }, () => randomToken()));
    expect(tokens.size).toBe(200);
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(randomId()).toHaveLength(14);
  });
  it('salts passwords and verifies them', async () => {
    const [a, b] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
    expect(a).not.toBe(b);
    expect(await verifyPassword(PASSWORD, a)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}.`, a)).toBe(false);
    expect(await verifyPassword(PASSWORD, 'nonsense')).toBe(false);
  });
});

describe('accounts', () => {
  it('registers, stores only digests and sets hardened cookies', async () => {
    const b = new Browser();
    await b.register('ledger');
    const cookie = b.setCookies.find((c) => c.includes('cl_session'))!;
    expect(cookie).toMatch(/^__Host-cl_session=/);
    for (const flag of ['HttpOnly', 'SameSite=Lax', 'Secure', 'Path=/']) expect(cookie).toContain(flag);
    const row = (await env.DB.prepare('SELECT token_hash FROM sessions').first<{ token_hash: string }>())!;
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(cookie).not.toContain(row.token_hash);
    const secrets = (await env.DB.prepare('SELECT password_hash, recovery_hash FROM credentials').first<Record<string, string>>())!;
    expect(JSON.stringify(secrets)).not.toContain(PASSWORD);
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
  it('refuses weak passwords, reserved handles and duplicates', async () => {
    const b = new Browser();
    for (const [handle, password] of [['fine-name', 'short'], ['fine-name', 'fine-name-123'], ['admin', PASSWORD], ['No Good!', PASSWORD], ['record-office', PASSWORD]]) {
      expect((await b.post('/register', { handle: handle!, name: '', password: password! })).status).toBe(422);
    }
    expect(b.jar.size).toBe(0);
  });
  it('signs out, signs in and gives the same answer for a wrong password and an unknown handle', async () => {
    const b = new Browser();
    await b.register('returning');
    await b.post('/sign-out');
    expect((await b.get('/account')).status).toBe(303);
    const wrong = await (await b.post('/sign-in', { handle: 'returning', password: 'wrong wrong wrong' })).text();
    const nobody = await (await b.post('/sign-in', { handle: 'nobody-here', password: 'wrong wrong wrong' })).text();
    for (const page of [wrong, nobody]) expect(page).toContain('That handle and password do not match.');
    expect((await b.post('/sign-in', { handle: 'Returning', password: PASSWORD })).status).toBe(303);
    expect((await b.get('/account')).status).toBe(200);
  });
  it('limits guesses against one handle', async () => {
    const b = new Browser();
    await b.register('guarded');
    const other = new Browser();
    for (let i = 0; i < 8; i++) await other.post('/sign-in', { handle: 'guarded', password: `guess number ${i}` });
    const res = await other.post('/sign-in', { handle: 'guarded', password: PASSWORD });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('Too many attempts');
  });
  it('recovers with the one-time code, ends other sessions and retires the code', async () => {
    const b = new Browser();
    const code = await b.register('forgetful');
    const other = new Browser();
    const fields = { handle: 'forgetful', code: code.toLowerCase().replaceAll('-', ' '), password: 'another long phrase' };
    const res = await other.post('/recover', fields);
    expect(res.status).toBe(200);
    expect((await b.get('/account')).status).toBe(303);
    expect((await new Browser().post('/recover', fields)).status).toBe(422);
    expect((await new Browser().post('/sign-in', { handle: 'forgetful', password: 'another long phrase' })).status).toBe(303);
  });
  it('never redirects to another site after signing in', async () => {
    const b = new Browser();
    await b.register('careful');
    await b.post('/sign-out');
    for (const next of ['https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)']) {
      const res = await b.post('/sign-in', { handle: 'careful', password: PASSWORD, next });
      expect(new URL(res.headers.get('location')!, ORIGIN).origin).toBe(ORIGIN);
      await b.post('/sign-out');
    }
  });
  it('exports personal data and deletes the account with everything in it', async () => {
    const b = new Browser();
    await b.register('leaver');
    await b.choose('the-listening-stick', 1, 'ls-1-a');
    await b.post('/library/save', { type: 'passage', id: 'ps_seed_listening' });
    const data = (await (await b.get('/account/export.json')).json()) as { format: string; content: Record<string, unknown[]> };
    expect(data.format).toBe('crossleaf-export');
    expect(data.content.firstChoices).toHaveLength(1);
    expect(data.content.walks).toHaveLength(1);
    expect(data.content.saved).toHaveLength(1);
    expect(JSON.stringify(data)).not.toMatch(/password|token_hash|recovery/i);

    expect((await b.post('/account/delete', { password: 'not it at all' })).status).toBe(422);
    expect((await b.post('/account/delete', { password: PASSWORD, writing: 'erase' })).status).toBe(303);
    for (const [table, where] of [['users', 'is_seed = 0'], ['credentials', '1'], ['sessions', '1'], ['bookmarks', '1'], ['first_picks', '1'], ['runs', '1']]) {
      expect(await count(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)).toBe(0);
    }
    expect(await count(`SELECT n FROM choice_stats WHERE choice_id = 'ls-1-a'`)).toBe(0);
  });
  it('has the shape a replacement provider needs', () => {
    const p = getAuthProvider(env);
    expect(p.id).toBe('local');
    expect(p.features.password).toBe(true);
  });
});

describe('CSRF and headers', () => {
  it.each([['a foreign origin', 'https://evil.test'], ['a null origin', 'null'], ['no origin at all', null]])('refuses a form from %s', async (_, origin) => {
    const b = new Browser();
    const res = await b.post('/register', { handle: 'victim', password: PASSWORD }, { origin });
    expect(res.status).toBe(403);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE is_seed = 0')).toBe(0);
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
    await a.register('author-a');
    await b.register('author-b');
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
    await b.register('troubled');
    const admin = new Browser();
    await admin.register('keeper');
    await makeAdmin('keeper');
    const id = await env.DB.prepare(`SELECT id FROM users WHERE handle = 'troubled'`).first<string>('id');
    await admin.post(`/moderation/user/${id}`, { standing: 'suspended' });
    expect((await b.get('/account')).status).toBe(303);
    expect((await b.post('/sign-in', { handle: 'troubled', password: PASSWORD })).status).toBe(422);
  });
});
