// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/**
 * Walks through a running Crossleaf from the outside, as a reader and then as an author.
 *
 *   npm run smoke                        against http://localhost:8787
 *   npm run smoke -- https://example     against anywhere else
 *
 * It makes one account and deletes it at the end, and clears its own choices, so the splits end as they began.
 */
import { Authenticator } from './authenticator.ts';

const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/$/, '');
const jar = new Map<string, string>();
const device = new Authenticator(new URL(base).origin);
let failures = 0;
/** The CSRF token from the last page seen. Forgotten whenever the session changes. */
let token = '';

async function call(path: string, body?: Record<string, string> | string, method = body === undefined ? 'GET' : 'POST', accept = '*/*') {
  if (method !== 'GET' && !token) await call('/charter');
  const res = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: {
      cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      accept,
      ...(method !== 'GET' && { origin: base, 'x-csrf-token': token }),
      ...(typeof body === 'string' && { 'content-type': 'application/json' }),
    },
    body: typeof body === 'object' ? new URLSearchParams(body) : body,
  });
  for (const line of res.headers.getSetCookie()) {
    const [pair = ''] = line.split(';');
    const at = pair.indexOf('=');
    if (pair.slice(0, at).endsWith('cl_session')) token = '';
    if (/max-age=0/i.test(line)) jar.delete(pair.slice(0, at));
    else jar.set(pair.slice(0, at), pair.slice(at + 1));
  }
  const text = await res.text();
  token = /<meta name="csrf-token" content="([^"]+)"/.exec(text)?.[1] ?? /"csrf":"([^"]+)"/.exec(text)?.[1] ?? token;
  if (/\b(?:nvapi|tvly|sk-ant)-[\w-]{12,}/.test(text + JSON.stringify([...res.headers]))) check(`${path} gives away no key`, false);
  return { status: res.status, location: res.headers.get('location') ?? '', headers: res.headers, text };
}
/** Both halves of a passkey ceremony, answered by a software device. */
async function passkey(kind: 'create' | 'get', path: string, input: object = {}, extra: object = {}) {
  const start = await call(`${path}/start`, JSON.stringify(input), 'POST');
  if (start.status !== 200) return { status: start.status, body: {} as Record<string, string> };
  const { challengeId, options } = JSON.parse(start.text);
  const finish = await call(`${path}/finish`, JSON.stringify({ challengeId, response: await device[kind](options), ...extra }), 'POST');
  return { status: finish.status, body: JSON.parse(finish.text) as Record<string, string> };
}
function check(what: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? '  ok ' : 'FAIL '} ${what}${ok || !detail ? '' : ` (${detail})`}`);
}
const total = (html: string) => Number(/n = ([\d,]+), first visits only/.exec(html)?.[1]?.replace(',', ''));

console.log(`Crossleaf at ${base}\n\nReading`);
const passage = '/p/the-listening-stick';
for (const path of ['/', '/today', '/explore', passage, '/j/ls-1', '/library', '/create', '/charter', '/sign-in', '/register', '/recover', '/robots.txt', '/sitemap.xml', '/feed.xml', '/favicon.svg']) {
  const { status } = await call(path);
  check(`GET ${path}`, status === 200, String(status));
}
const opening = (await call('/')).text;
check('the front page is one screen that leads to today’s story', opening.includes('class="starter"') && opening.includes('href="/today"') && !opening.includes('<footer'));
check('today’s edition has a number', /Today’s Crossroads #\d{3}/.test((await call('/today')).text));
check('the brand leads back to it', (await call('/today')).text.includes('<a class="brand" href="/"'));
check('old writing addresses still arrive', (await call('/studio')).location.endsWith('/create'));
check('an unknown page is a tidy 404', (await call('/no-such-page')).status === 404);
check('reading alone sets no cookie', jar.size === 0);

console.log('\nChoosing and Rewind');
await call(`${passage}/choose`, { step: "1", choice: 'ls-1-a' });
const before = total((await call(`${passage}/1`)).text);
check('the split shows an exact n', before > 0);
const reason = (value: string) => call(`${passage}/reason`, { step: '1', reason: value });
check('a reason we did not offer is refused', (await reason('because')).status === 400);
await reason('gut');
check('one we did is kept', (await call(`${passage}/1`)).text.includes('You said ‘Gut instinct’'));
await call(`${passage}/rewind`, { keep: '0' });
await call(`${passage}/choose`, { step: "1", choice: 'ls-1-c' });
check('a second pick after Rewind is not counted', total((await call(`${passage}/1`)).text) === before);
await call(`${passage}/rewind`, { keep: '0' });
for (const [i, choice] of ['ls-1-a', 'ls-2-a', 'ls-3-b', 'ls-5-b', 'ls-6-b'].entries()) await call(`${passage}/choose`, { step: String(i + 1), choice });
const ending = (await call(`${passage}/end`)).text;
check('the end page has a result to copy', /<pre[^>]*>Crossleaf[^<]*The Listening Stick\n[◈◇○ ]+·[^<]*My instinct: /.test(ending));
check('and two ways on', (/<nav class="next"[\s\S]*?<\/nav>/.exec(ending)?.[0].match(/<a /g) ?? []).length === 2);
const finished = async () => /Stories finished<\/dt><dd>1</.test((await call('/ledger')).text);
check('the Instinct Profile counts it', await finished());

console.log('\nSearch, Forks and backlinks');
check('search finds a Junction', (await call('/explore?q=nodding')).text.includes('Nodding'));
check('awkward search input is harmless', (await call(`/explore?q=${encodeURIComponent('"NEAR( OR *')}`)).status === 200);
check('a Junction lists its Fork', (await call('/j/ls-5')).text.includes('/j/fk_seed_metre'));
check('the Fork links back', (await call('/j/fk_seed_metre')).text.includes('/j/ls-5'));

console.log('\nSecurity');
const front = await call('/');
const csp = front.headers.get('content-security-policy') ?? '';
check('the policy allows only scripts with this page’s nonce', /script-src 'nonce-[\w-]+'/.test(csp) && !/unsafe|\*/.test(csp));
check('nothing may frame the site', csp.includes("frame-ancestors 'none'"));
check('the usual headers are there', ['x-content-type-options', 'referrer-policy', 'permissions-policy'].every((h) => front.headers.has(h)));
check('HTTPS is remembered', !base.startsWith('https:') || front.headers.has('strict-transport-security'));
check('private pages are not stored', (await call('/sign-in')).headers.get('cache-control') === 'no-store, private');
const real = token;
token = 'wrong';
check('a form without the right token is refused', (await call('/prefs', { theme: 'ink' })).status === 400);
token = real;
check('so is one with a field we did not ask for', (await call('/prefs', { theme: 'ink', role: 'admin' })).status === 400);
check('AI tools need an account', [401, 303, 503].includes((await call('/api/ai/glossary', { junction: 'ls-3' })).status));

console.log('\nAccount');
const username = `Smoke${crypto.randomUUID().slice(0, 8)}`;
const free = async () => JSON.parse((await call(`/api/auth/username-available?username=${username}`)).text).available as boolean;
check('a new username is free', await free());
const joined = await passkey('create', '/api/auth/register', { username });
check('registering with a passkey gives a recovery key', joined.status === 201 && /^[A-Z2-9]{4}(-[A-Z2-9]{4}){7}$/.test(joined.body.recoveryKey ?? ''), String(joined.status));
check('and then the username is taken', !(await free()));
check('the anonymous walk came along', (await call(`${passage}/end`)).status === 200);
check('and so did the Instinct Profile', await finished());
check('and was not counted twice', total((await call(`${passage}/1`)).text) === before);
await call('/sign-out', {});
check('signing out closes the account page', (await call('/account')).status === 303);
await passkey('get', '/api/auth/login');
check('signing in with the passkey opens it again', (await call('/account')).status === 200);
await call('/prefs', { theme: 'ink', size: 'l', face: 'sans' });
check('the theme is remembered', (await call('/')).text.includes('data-theme="ink"'));

console.log('\nWriting');
const lines = (n: number) => Array(n).fill('kettle').join(' ');
const fork = await call('/create/fork', {
  from: 'ls-3', choice: '', title: 'Smoke test Fork', type: 'FORKS_INTO', stamp: 'SCENARIO', disclosure: 'human-written', domain: '',
  body: lines(60), decision: lines(40), outcome: lines(40), intent: 'save',
});
const forkId = fork.location.split('/').at(-1)!.split('?')[0]!;
check('a Quick Fork saves as a draft', fork.status === 303 && forkId.startsWith('fk_'), String(fork.status));
check('its Markdown export works', (await call(`/create/fork/${forkId}/export.md`)).text.startsWith('# Smoke test Fork'));
const started = await call('/create/passage', { title: 'Smoke test Passage' });
const passageId = started.location.split('/').at(-1)!;
const exported = await call(`/create/passage/${passageId}/export.json`);
const doc = JSON.parse(exported.text).content.document;
const saved = await call(`/api/passages/${passageId}`, JSON.stringify({ ...doc, standfirst: 'Saved by the smoke test.' }), 'PUT');
check('the composer saves', saved.status === 200, String(saved.status));
check('the validator stops an unfinished Passage', (await call(`/api/passages/${passageId}/submit`, {})).status === 422);

console.log('\nAI');
const ai = JSON.parse((await call('/api/capabilities')).text).ai;
check(`capability flag reads ${ai.enabled ? 'active' : 'inactive'}, with ${ai.features.length} features`, ai.features.length === 10);
if (!ai.enabled) check('inactive tools say so plainly', (await call(`/create/passage/${passageId}`)).text.includes('add NVIDIA_API_KEY or AI_API_KEY to activate'));
else {
  const began = Date.now();
  const reply = await call('/api/ai/glossary', { junction: 'ls-3' }, 'POST', 'application/json');
  const answer = reply.status === 200 ? JSON.parse(reply.text) : {};
  check(`a real question gets an answer (${answer.result?.terms?.length} terms, ${answer.sources?.length} web sources, ${answer.cached ? 'cached' : `${((Date.now() - began) / 1000).toFixed(1)} s`})`, answer.ok === true && answer.result.terms.length > 0, `${reply.status} ${reply.text.slice(0, 160)}`);
}

console.log('\nLeaving');
check('personal data exports', JSON.parse((await call('/account/export.json')).text).format === 'crossleaf-export');
const { reauthToken } = (await passkey('get', '/api/me/reauth', {}, { scope: 'delete_account' })).body;
check('the account deletes', (await call('/api/me/delete', JSON.stringify({ reauthToken, keepWriting: false }), 'POST')).status === 200);
await call(`${passage}/choose`, { step: '1', choice: 'ls-1-b' });
check('its choices left the splits', total((await call(`${passage}/1`)).text) === before);
await call('/library/clear', {});
check('the old passkey no longer works', (await passkey('get', '/api/auth/login')).status === 401);

console.log(failures ? `\n${failures} failed` : '\nAll well');
process.exitCode = failures ? 1 : 0;
