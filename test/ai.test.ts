import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { toStrictSchema } from '../src/ai/feature';
import { createProvider, readAiConfig } from '../src/ai/provider';
import { createSearch, tidyQuery } from '../src/ai/search';
import { DORMANT_NOTE, FEATURES, runFeature } from '../src/ai/service';
import { editor } from '../src/ai/features/writing';
import { Browser, count, makeAdmin, samplePassage } from './helpers';

type Call = { url: string; headers: Headers; body: Record<string, any> };
let calls: Call[];
/** Stands in for the provider. Anything not scripted is a failure, so no test can reach the network. */
const mockFetch = (...replies: (Response | Error)[]) => {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    const next = replies.shift();
    if (!next) throw new Error('unexpected network call');
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal('fetch', fn);
  return fn;
};
const claude = (value: unknown, extra: object = {}) =>
  Response.json({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 100 }, ...extra });
const openai = (value: unknown, extra: object = {}) =>
  Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }], usage: { prompt_tokens: 50, completion_tokens: 10 }, ...extra });

const EDITOR = { summary: 'A steady start.', notes: [{ where: 'Moment 1', kind: 'clarity', concern: 'Whose kettle?', question: 'Who owns it?' }], strongest: 'Moment 2' };
const KEY = 'sk-ant-test-key-not-real';
const active = { AI_API_KEY: KEY } as Partial<Env>;
const json = { headers: { accept: 'application/json' } };

beforeEach(() => void (calls = []));
afterEach(() => void vi.unstubAllGlobals());

async function authorWithDraft(overrides: Partial<Env>, handle = 'drafter') {
  const b = new Browser(overrides);
  await b.register(handle);
  const id = (await b.post('/create/passage', { title: 'Kettle' })).headers.get('location')!.split('/').at(-1)!;
  await b.put(`/api/passages/${id}`, samplePassage(handle.replaceAll('-', '')));
  return { b, id };
}

describe('dormant, with no key', () => {
  it('publishes a capability flag and no configuration', async () => {
    const body = (await (await new Browser().get('/api/capabilities')).json()) as { ai: { enabled: boolean; features: { id: string }[] } };
    expect(body.ai.enabled).toBe(false);
    expect(body.ai.features.map((f) => f.id)).toEqual(FEATURES.map((f) => f.id));
    expect(body.ai.features).toHaveLength(10);
  });
  it('never touches the network or invents a result', async () => {
    const fetcher = mockFetch();
    const { b, id } = await authorWithDraft({});
    for (const f of FEATURES.filter((x) => x.id !== 'search')) {
      const res = await b.post(`/api/ai/${f.id}`, { passage: id }, json);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, message: DORMANT_NOTE });
    }
    await b.get('/explore?q=pump&meaning=1');
    expect(fetcher).not.toHaveBeenCalled();
    expect(await count('SELECT COUNT(*) AS n FROM ai_usage')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM ai_cache')).toBe(0);
  });
  it('shows every tool as inactive, with nothing left to press', async () => {
    const { b, id } = await authorWithDraft({});
    for (const path of [`/create/passage/${id}`, '/p/the-listening-stick/1', '/j/ls-1', '/explore']) {
      const html = await b.text(path);
      expect(html).toContain('add NVIDIA_API_KEY or AI_API_KEY to activate');
      expect(html).not.toContain('data-ai-state="active"');
      for (const [tag] of html.matchAll(/<form[^>]*action="\/api\/ai[^>]*>[\s\S]*?<\/form>/g)) expect(tag).toContain('disabled');
    }
  });
  it('treats a blank key, or an incomplete custom provider, as no key', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(readAiConfig({ AI_API_KEY: '  ' })).toBeNull();
    expect(readAiConfig({ AI_API_KEY: 'x', AI_PROVIDER: 'workers-ai' })).toBeNull();
    vi.restoreAllMocks();
  });
});

describe('choosing a provider', () => {
  it('needs nothing but the key for the two main providers', () => {
    expect(readAiConfig({ AI_API_KEY: KEY })).toMatchObject({ provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1' });
    expect(readAiConfig({ AI_API_KEY: 'sk-proj-x' })).toMatchObject({ provider: 'openai', baseUrl: 'https://api.openai.com/v1' });
    expect(readAiConfig({ AI_API_KEY: 'x', AI_BASE_URL: 'https://llm.test/v1/', AI_MODEL: 'm' })).toMatchObject({ provider: 'openai-compatible', baseUrl: 'https://llm.test/v1', model: 'm' });
    expect(readAiConfig({ AI_API_KEY: KEY, AI_MODEL: 'other' })?.model).toBe('other');
  });
  it('gives every feature a schema that strict modes accept', () => {
    const check = (n: any): void => {
      if (Array.isArray(n)) return n.forEach(check);
      if (!n || typeof n !== 'object') return;
      if (n.type === 'object') {
        expect(n.additionalProperties).toBe(false);
        expect(n.required).toEqual(Object.keys(n.properties));
      }
      Object.values(n).forEach(check);
    };
    for (const f of FEATURES) check(toStrictSchema(f.schema));
    expect(JSON.stringify(toStrictSchema(z.object({ pattern: z.string().min(3) })))).not.toContain('minLength');
  });
});

describe('active, with a mocked provider', () => {
  it('lights up with the key alone, calls once, caches and marks the disclosure', async () => {
    mockFetch(claude(EDITOR));
    const { b, id } = await authorWithDraft(active);
    expect(await b.text(`/create/passage/${id}`)).toContain('data-ai-state="active"');
    expect(((await (await b.get('/api/capabilities')).json()) as { ai: { enabled: boolean } }).ai.enabled).toBe(true);

    const first = (await (await b.post('/api/ai/editor', { passage: id }, json)).json()) as { ok: boolean; cached: boolean; html: string; aiDisclosure: string };
    expect(first).toMatchObject({ ok: true, cached: false, aiDisclosure: 'human-edited with AI assistance' });
    expect(first.html).toContain('Whose kettle?');
    const second = (await (await b.post('/api/ai/editor', { passage: id }, json)).json()) as { cached: boolean };
    expect(second.cached).toBe(true);
    expect(calls).toHaveLength(1);

    const [call] = calls;
    expect(call!.url).toBe('https://api.anthropic.com/v1/messages');
    expect(call!.headers.get('x-api-key')).toBe(KEY);
    expect(call!.headers.get('anthropic-version')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(call!.body.output_config.format.type).toBe('json_schema');
    expect(call!.body.max_tokens).toBeLessThanOrEqual(7000);
    expect(call!.body.messages[0].content).toContain('<material');

    // The author cannot take the disclosure back down.
    const saved = (await (await b.put(`/api/passages/${id}`, samplePassage('drafter'))).json()) as { aiDisclosure: string };
    expect(saved.aiDisclosure).toBe('human-edited with AI assistance');
    expect(await count('SELECT SUM(input_tokens + output_tokens) AS n FROM ai_usage')).toBe(1000);
  });

  it('never lets the key reach a page, a reply or the database', async () => {
    mockFetch(claude(EDITOR));
    const { b, id } = await authorWithDraft(active);
    const reply = await (await b.post('/api/ai/editor', { passage: id }, json)).text();
    const pages = await Promise.all([`/create/passage/${id}`, '/api/capabilities', '/account/export.json'].map((p) => b.text(p)));
    const stored = JSON.stringify([(await env.DB.prepare('SELECT * FROM ai_cache').all()).results, (await env.DB.prepare('SELECT * FROM ai_usage').all()).results]);
    for (const text of [reply, ...pages, stored]) expect(text).not.toContain(KEY);
  });

  it('escapes whatever the model says', async () => {
    mockFetch(claude({ ...EDITOR, summary: '<script>alert(1)</script>' }));
    const { b, id } = await authorWithDraft(active);
    const body = (await (await b.post('/api/ai/editor', { passage: id }, json)).json()) as { html: string };
    expect(body.html).toContain('&lt;script&gt;');
  });

  it('turns every kind of failure into a calm message and leaves the draft alone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { b, id } = await authorWithDraft(active);
    mockFetch(
      new Response('{"error":"secret upstream detail"}', { status: 401 }), new Response('', { status: 529 }), new Response('', { status: 500 }), new Error('socket'),
      claude(EDITOR, { stop_reason: 'refusal' }), claude(EDITOR, { stop_reason: 'max_tokens' }), claude('not json'), claude({ summary: 'only' }),
    );
    for (let i = 0; i < 8; i++) {
      const res = await b.post('/api/ai/editor', { passage: id }, json);
      expect([429, 503]).toContain(res.status);
      const body = (await res.json()) as { ok: boolean; message: string };
      expect(body.ok).toBe(false);
      expect(body.message).not.toMatch(/secret|undefined|HTTP/);
    }
    expect(await count(`SELECT COUNT(*) AS n FROM passages WHERE ai_floor IS NOT NULL AND is_seed = 0`)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM ai_cache')).toBe(0);
    vi.restoreAllMocks();
  });

  it('holds each account to a daily allowance and the site to a token cap', async () => {
    const fetcher = vi.fn(async () => claude(EDITOR)) as unknown as typeof fetch;
    const on = { ...env, ...active } as Env;
    for (let i = 0; i < editor.perDay; i++) expect((await runFeature(on, 'us_x', editor, `prompt ${i}`, { fetcher })).ok).toBe(true);
    expect(await runFeature(on, 'us_x', editor, 'one more', { fetcher })).toMatchObject({ ok: false, reason: 'limit' });
    expect((await runFeature(on, 'us_y', editor, 'someone else', { fetcher })).ok).toBe(true);
    expect(await runFeature({ ...on, AI_DAILY_TOKEN_CAP: '500' } as Env, 'us_z', editor, 'capped', { fetcher })).toMatchObject({ ok: false, reason: 'site-limit' });
    expect(fetcher).toHaveBeenCalledTimes(editor.perDay + 1);
  });

  it('speaks to OpenAI, and falls back to plain JSON on a compatible server without schemas', async () => {
    mockFetch(openai(EDITOR), new Response('', { status: 400 }), openai(EDITOR));
    const request = { system: 's', prompt: 'p', schema: { type: 'object' }, name: 'editor', maxTokens: 10, effort: 'low' as const };
    await createProvider(readAiConfig({ AI_API_KEY: 'sk-proj-x' })!).complete(request);
    expect(calls[0]!.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer sk-proj-x');
    expect(calls[0]!.body).toMatchObject({ max_completion_tokens: 10, response_format: { type: 'json_schema', json_schema: { strict: true } } });

    const reply = await createProvider(readAiConfig({ AI_API_KEY: 'x', AI_BASE_URL: 'https://llm.test/v1', AI_MODEL: 'm' })!).complete(request);
    expect(reply).toMatchObject({ inputTokens: 50, outputTokens: 10 });
    expect(calls[2]!.body.response_format).toBeUndefined();
    expect(calls[2]!.body.messages[0].content).toContain('JSON Schema');
  });

  it('runs the reader and moderator tools, and drops link suggestions that do not exist', async () => {
    mockFetch(
      claude({ suggestions: [{ id: 'made_up', type: 'REFERENCES', reason: 'No.' }, { id: 'fk_seed_drawer', type: 'REFERENCES', reason: 'Both ask what a record leaves out.' }] }),
      claude({ terms: [{ term: 'Correlator', meaning: 'A device that compares sounds.', web: [] }], context: '' }),
      claude({ summary: 'Routine.', priority: 'routine', signals: [], questions: [] }),
    );
    const b = new Browser(active);
    await b.register('reader');
    const links = (await (await b.post('/api/ai/crosslinks', { junction: 'ls-6' }, json)).json()) as { result: { suggestions: { id: string; title: string }[] } };
    expect(links.result.suggestions.map((s) => s.id)).toEqual(['fk_seed_drawer']);
    expect(((await (await b.post('/api/ai/glossary', { junction: 'ls-3' }, json)).json()) as { ok: boolean }).ok).toBe(true);
    // Reading notes are shared, so other readers see them without spending anything.
    expect(await new Browser(active).text('/p/the-listening-stick')).toBeTruthy();

    expect((await b.post('/api/ai/triage', { passage: 'ps_seed_listening' }, json)).status).toBe(404);
    await makeAdmin('reader');
    expect((await b.post('/api/ai/triage', { passage: 'ps_seed_listening' }, json)).status).toBe(200);
    expect((await b.post('/api/ai/debrief', { passage: 'the-listening-stick' }, json)).status).toBe(404);
    expect(calls).toHaveLength(3);
  });

  it('debriefs a finished path', async () => {
    mockFetch(claude({ pattern: 'You kept the street supplied.', tradeOffs: [{ gained: 'Trust', gaveUp: 'Time' }], divergence: '', question: 'Who else was awake?' }));
    const b = new Browser(active);
    await b.register('walker');
    for (const [i, c] of ['ls-1-a', 'ls-2-a', 'ls-3-b', 'ls-5-b', 'ls-6-b'].entries()) await b.choose('the-listening-stick', i + 1, c);
    const res = (await (await b.post('/api/ai/debrief', { passage: 'the-listening-stick' }, json)).json()) as { html: string };
    expect(res.html).toContain('You kept the street supplied.');
  });

  it('widens a search by meaning only when asked', async () => {
    mockFetch(claude({ phrases: ['pharmacy', 'recall'] }));
    const b = new Browser(active);
    await b.register('seeker');
    expect(await b.text('/explore?q=zzzz')).toContain('Nothing found');
    expect(calls).toHaveLength(0);
    expect(await b.text('/explore?q=zzzz&meaning=1')).toContain('The box at the back of the cupboard');
    expect(calls).toHaveLength(1);
  });

  it('marks an accepted translation for good', async () => {
    const { b, id } = await authorWithDraft(active);
    await b.post(`/api/passages/${id}/translated`);
    const saved = (await (await b.put(`/api/passages/${id}`, samplePassage('drafter'))).json()) as { aiDisclosure: string };
    expect(saved.aiDisclosure).toBe('translated with AI');
  });
});

describe('NVIDIA, with Tavily for the live web', () => {
  const NIM = 'https://integrate.api.nvidia.com/v1/chat/completions';
  const TAVILY = 'https://api.tavily.com/search';
  const keys = { NVIDIA_API_KEY: 'nv-test-not-real', TAVILY_API_KEY: 'tv-test-not-real' };
  const live = keys as Partial<Env>;
  const asks = (...queries: string[]) =>
    Response.json({ choices: [{ finish_reason: 'tool_calls', message: { content: null, tool_calls: queries.map((query, i) => ({ id: `c${i}`, type: 'function', function: { name: 'web_search', arguments: JSON.stringify({ query }) } })) } }], usage: { prompt_tokens: 20, completion_tokens: 5 } });
  const quiet = () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'No need.' } }] });
  const results = () =>
    Response.json({ results: [
      { title: 'How correlators work', url: 'https://www.water.test/correlators', content: 'They compare the arrival of a sound.' },
      { title: 'Plain', url: 'http://plain.test/', content: 'Not served over HTTPS.' },
      { title: 'Script', url: 'javascript:alert(1)', content: 'No.' },
    ] });
  const GLOSSARY = { terms: [{ term: 'Correlator', meaning: 'A device that compares sounds.', web: [1, 9] }], context: '' };
  const reader = async (name: string) => {
    const b = new Browser(live);
    await b.register(name);
    return b;
  };
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  it('takes the NVIDIA key first and never sends it anywhere else', () => {
    expect(readAiConfig({ NVIDIA_API_KEY: 'k', AI_API_KEY: KEY, AI_BASE_URL: 'https://elsewhere.test/v1', AI_PROVIDER: 'openai' })).toMatchObject({ provider: 'nvidia', key: 'k', baseUrl: 'https://integrate.api.nvidia.com/v1' });
    expect(readAiConfig({ AI_API_KEY: KEY, AI_PROVIDER: 'nvidia' })).toMatchObject({ provider: 'anthropic' });
  });
  it('searches when the model asks, and names its sources', async () => {
    mockFetch(asks('leak correlator'), results(), openai(GLOSSARY));
    const b = await reader('Searcher');
    const res = await b.post('/api/ai/glossary', { junction: 'ls-3' }, json);
    const body = (await res.json()) as { sources: { url: string; site: string }[]; html: string };
    expect(calls.map((c) => c.url)).toEqual([NIM, TAVILY, NIM]);
    expect(calls.map((c) => c.headers.get('authorization'))).toEqual([`Bearer ${keys.NVIDIA_API_KEY}`, `Bearer ${keys.TAVILY_API_KEY}`, `Bearer ${keys.NVIDIA_API_KEY}`]);
    expect(calls[0]!.body.tools[0].function.name).toBe('web_search');
    expect(calls[2]!.body.messages.find((m: { role: string }) => m.role === 'tool').content).toContain('They compare the arrival');
    expect(body.sources).toEqual([{ title: 'How correlators work', url: 'https://www.water.test/correlators', site: 'water.test' }]);
    expect(body.html).toContain('href="https://www.water.test/correlators"');
    expect(body.html).toContain('Web source 1, water.test');
    expect(body.html).not.toContain('Web source 9');
    for (const text of [JSON.stringify(body), JSON.stringify([...res.headers]), JSON.stringify((await env.DB.prepare('SELECT * FROM ai_cache').all()).results)]) {
      for (const key of Object.values(keys)) expect(text).not.toContain(key);
    }
    // Reading notes are shared: the next reader sees them, sources and all, without a further request.
    const other = new Browser(live);
    await b.choose('the-listening-stick', 1, 'ls-1-a');
    for (const [i, c] of ['ls-1-a', 'ls-2-a'].entries()) await other.choose('the-listening-stick', i + 1, c);
    expect(await other.text('/p/the-listening-stick/3')).toContain('How correlators work');
    expect(calls).toHaveLength(3);
  });
  it('answers without the web when nothing is asked, found or allowed', async () => {
    const request = { system: 's', prompt: 'p', schema: { type: 'object' }, name: 'glossary', maxTokens: 10, effort: 'low' as const };
    mockFetch(quiet(), openai(GLOSSARY), asks('a'), new Response('secret detail', { status: 500 }), openai(GLOSSARY));
    const provider = createProvider(readAiConfig(keys)!);
    const search = createSearch(keys, async () => true)!;
    expect((await provider.complete({ ...request, search })).sources).toEqual([]);
    expect((await provider.complete({ ...request, search })).sources).toEqual([]);
    expect(await createSearch(keys, async () => false)!('anything')).toEqual([]);
    expect(createSearch({}, async () => true)).toBeNull();
    expect(calls).toHaveLength(5);
  });
  it('tries its second model once when the first is busy or failing, then says so calmly', async () => {
    mockFetch(new Response('', { status: 429 }), openai(EDITOR), new Response('', { status: 503 }), new Response('upstream secret', { status: 429, headers: { 'retry-after': '17' } }));
    const { b, id } = await authorWithDraft(live, 'fallback');
    expect((await b.post('/api/ai/editor', { passage: id }, json)).status).toBe(200);
    expect(calls[0]!.body.model).not.toBe(calls[1]!.body.model);
    const doc = samplePassage('fallback');
    await b.put(`/api/passages/${id}`, { ...doc, title: 'Another kettle' });
    const res = await b.post('/api/ai/editor', { passage: id }, json);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('17');
    expect(await res.text()).not.toContain('secret');
    expect(calls).toHaveLength(4);
  });
  it('does not repeat a request that was refused for its key', async () => {
    mockFetch(new Response('', { status: 401 }));
    const { b, id } = await authorWithDraft(live, 'badkey');
    expect((await b.post('/api/ai/editor', { passage: id }, json)).status).toBe(503);
    expect(calls).toHaveLength(1);
  });
  it('never offers a search for a LIVED REPORT', async () => {
    const CITATIONS = { claims: [], stamp: 'fits', stampReason: '' };
    mockFetch(openai(CITATIONS), quiet(), openai(CITATIONS));
    const { b, id } = await authorWithDraft(live, 'witness');
    await b.put(`/api/passages/${id}`, { ...samplePassage('witness'), stamp: 'LIVED REPORT' });
    await b.post('/api/ai/citations', { passage: id }, json);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.tools).toBeUndefined();
    await b.put(`/api/passages/${id}`, samplePassage('witness'));
    await b.post('/api/ai/citations', { passage: id }, json);
    expect(calls[1]!.body.tools).toHaveLength(1);
  });
  it('keeps contact details out of search queries', () => {
    expect(tidyQuery('call jo@home.test on 07700 900 123\nabout cholera 1854')).toBe('call on about cholera 1854');
    expect(tidyQuery('x'.repeat(900))).toHaveLength(200);
  });
  it('limits how often one account can ask, and says when to come back', async () => {
    mockFetch();
    const b = await reader('Hurried');
    let res = await b.post('/api/ai/debrief', { passage: 'the-listening-stick' }, json);
    for (let i = 0; i < 30; i++) res = await b.post('/api/ai/debrief', { passage: 'the-listening-stick' }, json);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
  });
  it('tells readers who receives their text', async () => {
    const page = await new Browser(live).text('/privacy');
    expect(page).toContain('NVIDIA');
    expect(page).toContain('Tavily');
    expect(await new Browser().text('/privacy')).not.toContain('Tavily');
  });
});
