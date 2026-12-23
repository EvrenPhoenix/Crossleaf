import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../src/lib/markdown';
import { redact } from '../src/lib/log';
import { passageDocSchema } from '../src/lib/schema';
import { Browser, count, samplePassage } from './helpers';

const DAY = 86_400_000;
const session = (b: Browser) => b.jar.get('__Host-cl_session')!;
const tokenIn = (html: string) => /<meta name="csrf-token" content="([^"]+)"/.exec(html)?.[1];

describe('CSRF tokens', () => {
  it('are in every page and every form that posts, and change on signing in', async () => {
    const b = new Browser();
    const before = await b.text('/');
    const token = tokenIn(before)!;
    expect(token).toBe(await b.token());
    await b.register('Tokens');
    for (const path of ['/', '/account', '/create', '/library', '/p/the-listening-stick/1', '/j/ls-1', '/create/fork?from=ls-1']) {
      const html = await b.text(path);
      const mine = tokenIn(html)!;
      expect(mine).not.toBe(token);
      const forms = html.match(/<form\b[^>]*method="post"[^>]*>(?:<input type="hidden" name="csrf" value="[^"]+"\/>)?/g) ?? [];
      expect(forms.length).toBeGreaterThan(0);
      for (const form of forms) expect(form).toContain(`name="csrf" value="${mine}"`);
    }
  });
  it('are required, and one session’s token is no use to another', async () => {
    const [a, b] = [new Browser(), new Browser()];
    await a.register('Alpha');
    await b.register('Bravo');
    for (const token of [null, '', 'wrong', await new Browser().token(), await a.token()]) {
      expect((await b.post('/account/profile', { name: 'Changed', bio: '' }, { token })).status).toBe(400);
      expect((await b.send('/api/me/recovery-key/confirm', { method: 'POST', token })).status).toBe(400);
    }
    expect(await count(`SELECT COUNT(*) AS n FROM users WHERE display_name = 'Changed'`)).toBe(0);
    expect((await b.post('/account/profile', { name: 'Changed', bio: '' })).status).toBe(303);
  });
  it('work from a hidden field, as a page without scripts sends them', async () => {
    const b = new Browser();
    expect((await b.post('/prefs', { theme: 'ink', csrf: await b.token() }, { token: null })).status).toBe(303);
  });
  it('come with the reply to signing in, for scripts that carry on without a new page', async () => {
    const b = new Browser();
    await b.register('Onward');
    const { body } = await b.sibling().ceremony<{ csrf: string }>('get', '/api/auth/login');
    expect(body.csrf).toMatch(/^[\w-]{43}$/);
  });
});

describe('headers', () => {
  it('allow only the scripts and styles this page wrote, by a nonce used once', async () => {
    const b = new Browser();
    const seen = new Set<string>();
    for (const path of ['/', '/', '/register', '/no-such-page']) {
      const res = await b.get(path);
      const csp = res.headers.get('content-security-policy')!;
      const nonce = /script-src 'nonce-([^']+)'/.exec(csp)![1]!;
      expect(csp).toContain(`style-src 'nonce-${nonce}'`);
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toMatch(/unsafe|\*|https?:/);
      const html = await res.text();
      const tags = html.match(/<script type="module"[^>]*>|<link rel="stylesheet"[^>]*>/g)!;
      for (const tag of tags) expect(tag).toContain(`nonce="${nonce}"`);
      expect(html).not.toMatch(/ style="| on[a-z]+="/);
      seen.add(nonce);
    }
    expect(seen.size).toBe(4);
  });
  it('are the strict set everywhere', async () => {
    for (const path of ['/', '/api/capabilities', '/feed.xml', '/no-such-page']) {
      const h = (await new Browser().get(path)).headers;
      expect(h.get('strict-transport-security')).toMatch(/max-age=\d{8}/);
      expect(h.get('x-content-type-options')).toBe('nosniff');
      expect(h.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(h.get('permissions-policy')).toContain('camera=()');
      expect(h.get('access-control-allow-origin')).toBeNull();
      expect(h.get('content-security-policy')).toContain("default-src 'none'");
    }
  });
  it('keep anything private out of every cache', async () => {
    const b = new Browser();
    for (const path of ['/sign-in', '/account', '/library', '/api/capabilities']) expect((await b.get(path)).headers.get('cache-control')).toBe('no-store, private');
    expect((await b.get('/')).headers.get('cache-control')).toContain('private');
    await b.register('Private');
    for (const path of ['/', '/account', '/account/export.json', '/p/the-listening-stick']) expect((await b.get(path)).headers.get('cache-control')).toBe('no-store, private');
  });
});

describe('sessions', () => {
  it('end after 30 days unused, and at 90 days whatever happens', async () => {
    const b = new Browser();
    await b.register('Timed');
    const row = () => env.DB.prepare('SELECT created_at, expires_at FROM sessions').first<{ created_at: number; expires_at: number }>();
    const first = (await row())!;
    expect(first.expires_at - first.created_at).toBe(30 * DAY);
    // On day 80, a visit can only extend it by ten more.
    await env.DB.prepare('UPDATE sessions SET created_at = created_at - ?1, rotated_at = rotated_at - ?1').bind(80 * DAY).run();
    expect((await b.get('/account')).status).toBe(200);
    const later = (await row())!;
    expect(later.expires_at - later.created_at).toBe(90 * DAY);
    await env.DB.prepare('UPDATE sessions SET created_at = created_at - ?').bind(11 * DAY).run();
    expect((await b.get('/account')).status).toBe(303);
  });
  it('are renewed when what they can do changes, and gone after signing out', async () => {
    const b = new Browser({ ADMIN_BOOTSTRAP_TOKEN: 'a-long-random-bootstrap-token' });
    await b.register('Riser');
    const other = b.sibling();
    await other.signIn();
    const held = session(b);
    await b.post('/account/admin', { token: 'a-long-random-bootstrap-token' });
    expect(session(b)).not.toBe(held);
    expect((await other.get('/account')).status).toBe(303);
    const last = session(b);
    await b.post('/sign-out');
    b.jar.set('__Host-cl_session', last);
    expect((await b.get('/account')).status).toBe(303);
  });
});

describe('input', () => {
  it('refuses fields it did not ask for, repeats and nonsense', async () => {
    const b = new Browser();
    await b.register('Strict');
    expect((await b.post('/account/profile', { name: 'S', bio: '', role: 'admin' })).status).toBe(400);
    const twice = new URLSearchParams([['theme', 'ink'], ['theme', 'paper']]);
    expect((await b.send('/prefs', { method: 'POST', body: twice })).status).toBe(400);
    await b.post('/prefs', { theme: '<b>' });
    expect(await b.text('/')).toContain('data-theme="auto"');
    expect(await count(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND handle = 'Strict'`)).toBe(0);
    const doc = samplePassage('strict');
    expect(passageDocSchema.safeParse(doc).success).toBe(true);
    expect(passageDocSchema.safeParse({ ...doc, status: 'published' }).success).toBe(false);
    expect(passageDocSchema.safeParse({ ...doc, citations: [{ title: 'T', publisher: '', url: 'http://plain.test/', date: '' }] }).success).toBe(false);
  });
  it('refuses a body that is too big', async () => {
    expect((await new Browser().post('/prefs', { theme: 'x'.repeat(40_000) })).status).toBe(413);
  });
  it('links only to https addresses', () => {
    expect(renderMarkdown('[a](https://a.test/)')).toContain('href="https://a.test/"');
    for (const url of ['http://a.test/', 'javascript:alert(1)', '//a.test', 'ftp://a.test']) expect(renderMarkdown(`[a](${url})`)).not.toContain('<a');
    expect(renderMarkdown('<b>x</b>')).not.toContain('<b>');
  });
  it('hands a Fork back intact when a source has the wrong kind of address', async () => {
    const b = new Browser();
    await b.register('Careful');
    const res = await b.post('/create/fork', { from: 'ls-3', title: 'Kept title', body: 'Kept words', intent: 'save', 'cite-title-0': 'A source', 'cite-url-0': 'http://plain.test/' });
    expect(res.status).toBe(422);
    const html = await res.text();
    for (const text of ['Kept title', 'Kept words', 'http://plain.test/', 'Source 1']) expect(html).toContain(text);
  });
});

describe('errors and logs', () => {
  it('say nothing about what went wrong inside', async () => {
    const broken = { DB: { prepare: () => { throw new Error('SQLITE secret detail at file.ts:12'); } } } as unknown as Partial<Env>;
    const error = console.error;
    const lines: string[] = [];
    console.error = (...a: unknown[]) => void lines.push(a.join(' '));
    const res = await new Browser(broken).get('/today').finally(() => (console.error = error));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toMatch(/SQLITE|file\.ts|Error:/);
    expect(lines.length).toBeGreaterThan(0);
  });
  it('still opens the front page when the database is down, without a made-up figure', async () => {
    const error = console.error;
    console.error = () => {};
    const down = { DB: { prepare: () => { throw new Error('down'); } } } as unknown as Partial<Env>;
    const res = await new Browser(down).get('/').finally(() => (console.error = error));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Free to read. No account needed.');
    expect(html).not.toMatch(/Edition #|\d%/);
  });
  it('take keys, tokens and addresses out of logs', () => {
    const text = redact(`Bearer abc123 ${'nvapi'}-${'x'.repeat(30)} ${'tvly'}-dev-${'y'.repeat(20)} a@b.test ${'z'.repeat(40)}`);
    expect(text).not.toMatch(/abc123|x{9}|y{9}|a@b|z{9}/);
  });
});
