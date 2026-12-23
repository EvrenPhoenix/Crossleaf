import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { broadStreet } from '../seed/content/broad-street';
import { createFork } from '../src/db/junctions';
import { passageById } from '../src/db/passages';
import { passageToMarkdown } from '../src/lib/export';
import { renderMarkdown } from '../src/lib/markdown';
import { starter } from '../src/lib/draft';
import { forkDocSchema, type PassageDoc, passageDocSchema } from '../src/lib/schema';
import { Browser, count, makeAdmin, samplePassage } from './helpers';

const words = (n: number) => Array(n).fill('kettle').join(' ');
const FORK = {
  from: 'ls-3', choice: '2', title: 'The noise was a fridge', type: 'CONTRADICTS', stamp: 'LIVED REPORT', disclosure: 'human-written', domain: 'Water leakage',
  body: words(60), decision: words(40), outcome: `${words(40)} **done**`, 'choice-label-0': 'Unplug it', 'choice-outcome-0': 'It goes quiet at last.',
};
const last = (res: Response) => res.headers.get('location')!.split('/').at(-1)!.split('?')[0]!;

let author: Browser;
let admin: Browser;
beforeEach(async () => {
  author = new Browser();
  await author.register('author');
  admin = new Browser();
  await admin.register('keeper');
  await makeAdmin('keeper');
});

describe('Quick Fork', () => {
  it('goes from form to review to publication, and tells the author', async () => {
    const id = last(await author.post('/create/fork', { ...FORK, intent: 'submit' }));
    expect((await new Browser().get(`/j/${id}`)).status).toBe(404);
    expect(await admin.text('/moderation')).toContain('The noise was a fridge');
    await admin.post(`/moderation/junction/${id}`, { decision: 'publish' });

    const reader = new Browser();
    const page = await reader.text(`/j/${id}`);
    expect(page).toContain('The noise was a fridge');
    expect(page).toContain('<strong>done</strong>');
    expect(await reader.text('/j/ls-3')).toContain(`/j/${id}`);
    expect(await author.text('/library')).toContain('has been published');
    expect(await count('SELECT COUNT(*) AS n FROM moderation_log')).toBe(1);
  });
  it('keeps a draft and says what is missing', async () => {
    const res = await author.post('/create/fork', { ...FORK, body: 'Too short.', decision: '', outcome: '', intent: 'submit' });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('words long');
    expect(await count(`SELECT COUNT(*) AS n FROM junctions WHERE kind = 'fork' AND status = 'draft'`)).toBe(1);
  });
  it('gives a reason when returned, and refuses to return without one', async () => {
    const id = last(await author.post('/create/fork', { ...FORK, intent: 'submit' }));
    expect((await admin.post(`/moderation/junction/${id}`, { decision: 'return' })).status).toBe(422);
    await admin.post(`/moderation/junction/${id}`, { decision: 'return', note: 'Please say which town.' });
    expect(await author.text(`/create/fork/${id}`)).toContain('Please say which town.');
  });
  it('caps a new account at three a week, and lets a trusted one go on', async () => {
    for (let i = 0; i < 3; i++) expect((await author.post('/create/fork', { ...FORK, title: `Fork ${i}`, intent: 'submit' })).status).toBe(303);
    const res = await author.post('/create/fork', { ...FORK, title: 'One too many', intent: 'submit' });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await res.text()).toContain('3 Forks a week');
    await env.DB.prepare(`UPDATE users SET standing = 'trusted' WHERE handle = 'author'`).run();
    expect((await author.post('/create/fork', { ...FORK, title: 'Now trusted', intent: 'submit' })).status).toBe(303);
  });
  it('tells the author of the step that was forked', async () => {
    const parent = last(await author.post('/create/fork', { ...FORK, intent: 'submit' }));
    await admin.post(`/moderation/junction/${parent}`, { decision: 'publish' });
    const other = new Browser();
    await other.register('other');
    const child = last(await other.post('/create/fork', { ...FORK, from: parent, choice: '', title: 'Ours was a pump', intent: 'submit' }));
    await admin.post(`/moderation/junction/${child}`, { decision: 'publish' });
    expect(await author.text('/library')).toContain('branched off');
  });
  it('never renders markup or script supplied by an author', async () => {
    const id = last(await author.post('/create/fork', { ...FORK, title: '<img src=x onerror=alert(1)>', body: `<script>alert(1)</script> [x](javascript:alert(1)) ${words(60)}`, intent: 'save' }));
    const page = await author.text(`/j/${id}`);
    expect(page).not.toMatch(/<img|<script>alert|href="javascript/);
  });
});

describe('Passage composer', () => {
  it('opens on a story that can be started without an account, and stores nothing until there is one', async () => {
    const visitor = new Browser();
    const page = await visitor.text('/create');
    const data = JSON.parse(/id="composer-data">([^<]+)</.exec(page)![1]!) as { signedIn: boolean; doc: PassageDoc };
    expect(data.signedIn).toBe(false);
    expect(data.doc.junctions.map((j) => j.choices.map((c) => c.next))).toEqual([[data.doc.junctions[1]!.id, data.doc.junctions[1]!.id], []]);
    expect(page).not.toContain('notes-tools');
    expect((await visitor.post('/api/passages', {})).status).toBe(401);
    expect((await visitor.get('/create')).headers.get('set-cookie')).toBeNull();
    expect(await author.text('/create')).toContain('notes-tools');
  });
  it('publishes the smallest story there is: one decision and an ending', async () => {
    const doc = starter('The Pipe at Number Nine');
    doc.standfirst = 'A pipe has burst upstairs.';
    doc.junctions[0]!.body = 'It is 3 am. A pipe has burst in the flat upstairs, and the owner is not picking up the phone.';
    doc.junctions[0]!.choices.forEach((c, i) => (c.label = ['Break the lock', 'Wait for the owner'][i]!));
    doc.junctions[1]!.body = 'She rings at seven, and thanks you.';
    const { body } = await author.json<{ id: string }>('/api/passages', doc);
    expect((await author.post(`/api/passages/${body.id}/submit`)).status).toBe(200);
  });
  const start = async () => last(await author.post('/create/passage', { title: 'Kettle' }));
  it('saves, validates, submits and publishes', async () => {
    const id = await start();
    expect((await author.post(`/api/passages/${id}/submit`)).status).toBe(422);
    expect((await author.put(`/api/passages/${id}`, samplePassage('one'))).status).toBe(200);
    expect(((await (await author.post(`/api/passages/${id}/submit`)).json()) as { ok: boolean }).ok).toBe(true);
    expect((await author.put(`/api/passages/${id}`, samplePassage('one'))).status).toBe(409);
    await admin.post(`/moderation/passage/${id}`, { decision: 'publish' });
    expect(await new Browser().text('/explore')).toContain('The Kettle by the Window');
    expect(await count(`SELECT COUNT(*) AS n FROM junction_edges WHERE type = 'LEADS_TO' AND from_id LIKE 'jn_one_%'`)).toBe(6);
  });
  it('creates a draft on its first save, and names the steps left without a name', async () => {
    const doc = samplePassage('new');
    doc.junctions[1]!.title = '';
    const { status, body } = await author.json<{ id: string; slug: string }>('/api/passages', doc);
    expect(status).toBe(201);
    const { id, slug } = body;
    const saved = (await passageById(env.DB, id))!;
    expect(saved.slug).toBe(slug);
    expect(saved.doc.junctions[1]!.title).not.toBe('');
    // Nobody else can save over it, and its steps cannot be claimed by another draft.
    expect((await admin.put(`/api/passages/${id}`, doc)).status).toBe(404);
    expect((await admin.post('/api/passages')).status).toBe(422);
    expect((await new Browser().post('/api/passages')).status).toBe(401);
  });
  it('lets an author play a draft, with a way back to writing', async () => {
    const id = await start();
    await author.put(`/api/passages/${id}`, samplePassage('play'));
    const { slug } = (await passageById(env.DB, id))!;
    expect(await author.text(`/p/${slug}`)).toContain('Back to writing');
    expect((await new Browser().get(`/p/${slug}`)).status).toBe(404);
  });
  it('does not count walks through an unpublished draft', async () => {
    const id = await start();
    await author.put(`/api/passages/${id}`, samplePassage('two'));
    const slug = (await env.DB.prepare('SELECT slug FROM passages WHERE id = ?').bind(id).first<string>('slug'))!;
    await author.choose(slug, 1, 'ch_two_1a');
    expect(await author.text(`/p/${slug}/1`)).toContain('The cup is poured');
    expect(await count('SELECT COUNT(*) AS n FROM first_picks')).toBe(0);
  });
  it('keeps Forks and splits attached when a step is edited, and drops what was removed', async () => {
    const id = await start();
    const doc = samplePassage('three');
    await author.put(`/api/passages/${id}`, doc);
    const userId = (await env.DB.prepare(`SELECT id FROM users WHERE handle = 'author'`).first<string>('id'))!;
    const fork = await createFork(env.DB, userId, 'jn_three_1', null, forkDocSchema.parse({ title: 'F', body: 'b', decision: 'd', outcome: 'o', type: 'FORKS_INTO', stamp: 'SCENARIO', aiDisclosure: 'human-written' }));
    doc.junctions[0]!.title = 'Renamed';
    doc.junctions[1]!.choices.pop();
    await author.put(`/api/passages/${id}`, doc);
    expect(await count('SELECT COUNT(*) AS n FROM junction_edges WHERE from_id = ? AND to_id = ?', 'jn_three_1', fork)).toBe(1);
    expect(await count(`SELECT COUNT(*) AS n FROM choices WHERE junction_id = 'jn_three_2'`)).toBe(1);
  });
  it('rejects anything that is not a Passage', async () => {
    const id = await start();
    for (const body of [null, [], { title: 1 }, { ...samplePassage('x'), stamp: 'TRUE' }, { ...samplePassage('x'), pillar: 'gossip' }]) {
      expect((await author.put(`/api/passages/${id}`, body)).status).toBe(422);
    }
  });
});

describe('the desk', () => {
  it('shows a week of totals and nothing about anybody in particular', async () => {
    await new Browser().choose('the-listening-stick', 1, 'ls-1-a');
    expect((await admin.text('/moderation')).replace(/<!--.*?-->/g, '')).toContain('1 reader started 1 story and finished 0. 2 people joined.');
  });
});

describe('reports', () => {
  it('can be made without an account and reach the desk', async () => {
    const res = await new Browser().post('/report', { type: 'junction', id: 'ls-1', reason: 'mislabelled', detail: 'Looks lived to me.' });
    expect(res.status).toBe(200);
    expect(await admin.text('/moderation')).toContain('Looks lived to me.');
  });
  it('lets a moderator hide an entry, which then disappears everywhere', async () => {
    await admin.post('/moderation/junction/fk_seed_metre', { decision: 'hide', note: 'Test.' });
    const b = new Browser();
    expect((await b.get('/j/fk_seed_metre')).status).toBe(404);
    expect(await b.text('/j/ls-5')).not.toContain('fk_seed_metre');
    expect(await b.text('/explore?q=instalments')).not.toContain('fk_seed_metre');
    await env.DB.prepare(`UPDATE junctions SET status = 'published' WHERE id = 'fk_seed_metre'`).run();
  });
});

describe('exports', () => {
  it('writes JSON that reads back as the same document', async () => {
    const id = last(await author.post('/create/passage', { title: 'Kettle' }));
    const doc = samplePassage('exp');
    await author.put(`/api/passages/${id}`, doc);
    const res = await author.get(`/create/passage/${id}/export.json`);
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename=".+\.json"$/);
    const file = (await res.json()) as { format: string; version: number; kind: string; content: { document: unknown } };
    expect(file).toMatchObject({ format: 'crossleaf-export', version: 1, kind: 'passage' });
    expect(passageDocSchema.parse(file.content.document)).toEqual(doc);

    const fork = last(await author.post('/create/fork', { ...FORK, intent: 'save' }));
    const forkFile = (await (await author.get(`/create/fork/${fork}/export.json`)).json()) as { content: { document: unknown } };
    expect(forkDocSchema.parse(forkFile.content.document)).toMatchObject({ title: FORK.title, type: 'CONTRADICTS' });
    expect(await author.text(`/create/fork/${fork}/export.md`)).toContain('- Disagrees with: Two sounds');
  });
  it('writes Markdown with constraints, choices, routes, dates and sources', () => {
    const md = passageToMarkdown(broadStreet.doc, { author: 'Record Office', status: 'published', publishedAt: Date.UTC(2026, 11, 11), url: 'https://atlas.test/p/x' });
    expect(md).toMatch(/^# Broad Street, September 1854\n/);
    for (const part of ['- Type of story: Documented', 'published, 11 December 2026', '- The pump: In use', '### Choice 2: Set the water aside', 'Leads to ‘Eighty-three doors’', 'What really happened', '[^1]: On the Mode of Communication of Cholera']) {
      expect(md).toContain(part);
    }
    expect(md).not.toMatch(/undefined|\[object|NaN/);
  });
});

describe('safe Markdown', () => {
  it('supports the small subset and nothing else', () => {
    expect(renderMarkdown('*a* **b**\n\n- one\n- two\n\n> said')).toBe('<p><em>a</em> <strong>b</strong></p><ul><li>one</li><li>two</li></ul><blockquote><p>said</p></blockquote>');
    expect(renderMarkdown('![x](https://a.test/x.png)')).not.toContain('<img');
    expect(renderMarkdown('[a](https://a.test/"onmouseover="x)')).not.toMatch(/"onmouseover="/);
    expect(renderMarkdown('[a](data:text/html,x)')).not.toContain('<a');
    expect(renderMarkdown('Said so.[^1] And.[^7]', 2)).toBe('<p>Said so.<a class="cite" href="#cite-1" aria-label="Source 1">1</a> And.</p>');
  });
});
