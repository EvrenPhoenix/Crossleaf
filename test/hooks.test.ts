import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { passages } from '../seed/content/index';
import { editionOf } from '../src/db/editions';
import { editionNumber, londonDay, nextMidnight, rhythm } from '../src/lib/day';
import { instinct, profile, shareCard } from '../src/lib/instinct';
import { choiceSchema } from '../src/lib/schema';
import { openingLine } from '../src/lib/text';
import { Browser, count, makeAdmin } from './helpers';

const DAY = 86_400_000;
const CLOCK = 'the-sixty-day-clock';
const run = (sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).run();
/** Real first picks by made-up readers, straight into the table the site counts from. */
const crowd = (junction: string, choice: string, n: number, reason: string | null = null) =>
  env.DB.batch(Array.from({ length: n }, (_, i) => env.DB.prepare(`INSERT INTO first_picks (reader_key, junction_id, choice_id, created_at, reason) VALUES (?, ?, ?, 1, ?)`).bind(`v:${choice}-${reason}-${i}`, junction, choice, reason)));
const PATH = ['a', 'a', 'a', 'a', 'a', 'a'].map((x, i) => `sd-${i + 1}-${x}`);
const walkClock = async (b: Browser) => {
  for (const [i, c] of PATH.entries()) await b.choose(CLOCK, i + 1, c);
};

describe('the daily edition', () => {
  it('turns at midnight in London, in winter and in summer', () => {
    expect(londonDay(Date.parse('2026-12-22T23:59:59Z'))).toBe(20809);
    expect(nextMidnight(Date.parse('2026-12-22T12:00:00Z'))).toBe(Date.parse('2026-12-23T00:00:00Z'));
    expect(londonDay(Date.parse('2026-07-01T23:30:00Z'))).toBe(Date.parse('2026-07-02') / DAY);
    expect(nextMidnight(Date.parse('2026-07-01T12:00:00Z'))).toBe(Date.parse('2026-07-01T23:00:00Z'));
    // The two days a year when the clocks change.
    expect(nextMidnight(Date.parse('2026-03-29T12:00:00Z'))).toBe(Date.parse('2026-03-29T23:00:00Z'));
    expect(nextMidnight(Date.parse('2026-10-25T12:00:00Z'))).toBe(Date.parse('2026-10-26T00:00:00Z'));
    expect(editionNumber(20809)).toBe('#001');
    expect(editionNumber(20822)).toBe('#014');
  });
  it('gives every story a turn, and never changes a day once it has begun', async () => {
    const start = Date.parse('2027-02-01T10:00:00Z');
    const seen: string[] = [];
    for (let i = 0; i < 10; i++) seen.push((await editionOf(env.DB, start + i * DAY))!.passageId);
    expect(new Set(seen.slice(0, 5)).size).toBe(5);
    expect(seen.slice(5)).toEqual(seen.slice(0, 5));
    await run(`UPDATE passages SET published_at = 1 WHERE slug = ?`, CLOCK);
    expect((await editionOf(env.DB, start + 3 * DAY))!.passageId).toBe(seen[3]);
    // Unless the story itself has been taken down.
    await run(`UPDATE passages SET status = 'hidden' WHERE id = ?`, seen[3]);
    const instead = (await editionOf(env.DB, start + 3 * DAY))!.passageId;
    await run(`UPDATE passages SET status = 'published' WHERE id = ?`, seen[3]);
    expect(instead).not.toBe(seen[3]);
  });
  it('counts down only for somebody who has finished today’s', async () => {
    const day = londonDay(Date.now());
    await run(`INSERT INTO editions (day, passage_id) VALUES (?, 'ps_seed_clock')`, day);
    const b = new Browser();
    expect(await b.text('/today')).toContain(`Today’s Crossroads ${editionNumber(day)}`);
    expect(await b.text('/today')).not.toContain('data-until');
    await walkClock(b);
    for (const path of ['/today', `/p/${CLOCK}/end`]) expect(await b.text(path)).toContain(`data-until="${nextMidnight(Date.now())}"`);
    expect(await b.text(`/p/${CLOCK}/end`)).toContain(`Crossleaf ${editionNumber(day)} — The Sixty-Day Clock`);
  });
  it('puts one true line on the front page', async () => {
    await run(`INSERT INTO editions (day, passage_id) VALUES (?, 'ps_seed_clock')`, londonDay(Date.now()));
    const line = async () => /<p class="meta">(Edition.*?)<\/p>/.exec(await new Browser().text('/'))![1]!.replace(/<[^>]+>/g, '');
    await crowd('sd-1', 'sd-1-a', 15);
    expect(await line()).toContain('says nothing for sixty days');
    await crowd('sd-1', 'sd-1-b', 5);
    expect(await line()).toContain('only 25% chose what really happened (n = 20)');
  });
  it('opens every example story on the tension, in two short lines', () => {
    for (const { doc } of passages) {
      const [one, two] = doc.junctions[0]!.body.split('\n\n');
      expect(openingLine(one!)).not.toContain('…');
      expect(two!.length).toBeLessThan(140);
    }
  });
});

describe('the reveal', () => {
  it('shows counts to a few readers, and percentages and a remark only to many', async () => {
    const b = new Browser();
    await crowd('sd-1', 'sd-1-b', 3);
    await b.choose(CLOCK, 1, 'sd-1-a');
    const few = await b.text(`/p/${CLOCK}/1`);
    expect(few).toContain('n = 4, first visits only');
    expect(few).not.toMatch(/\d%<\/span>|rare path|majority/);
    expect(few).toContain('60 days');
    await crowd('sd-1', 'sd-1-c', 16);
    const many = await b.text(`/p/${CLOCK}/1`);
    expect(many).toContain('You took the rare path — 5% chose this.');
    const crowded = new Browser();
    await crowded.choose(CLOCK, 1, 'sd-1-c');
    expect(await crowded.text(`/p/${CLOCK}/1`)).toContain('You moved with the majority — 81%.');
  });
  it('asks once what drove the choice, then lets the other side speak', async () => {
    await crowd('sd-1', 'sd-1-b', 3, 'proof');
    await crowd('sd-1', 'sd-1-c', 2, 'gut');
    await crowd('sd-1', 'sd-1-b', 4, 'skip');
    await crowd('sd-1', 'sd-1-a', 9, 'risk');
    const b = new Browser();
    await b.choose(CLOCK, 1, 'sd-1-a');
    expect(await b.text(`/p/${CLOCK}/1`)).toContain('What drove your choice?');
    expect((await b.post(`/p/${CLOCK}/reason`, { step: '1', reason: 'rules' })).headers.get('location')).toBe(`/p/${CLOCK}/1`);
    await b.post(`/p/${CLOCK}/reason`, { step: '1', reason: 'gut' });
    const page = await b.text(`/p/${CLOCK}/1`);
    expect(page).toContain('You said ‘Followed the rules’');
    expect(page).toContain('most often said ‘Needed more proof’ (3 of 5)');
    expect(page).not.toContain('What drove your choice?');
    // Going back and choosing again does not reopen the question.
    await b.post(`/p/${CLOCK}/rewind`, { keep: '0' });
    await b.choose(CLOCK, 1, 'sd-1-b');
    expect(await b.text(`/p/${CLOCK}/1`)).not.toContain('id="why"');
  });
  it('takes only the tags on offer, from somebody who was there', async () => {
    const b = new Browser();
    await b.choose(CLOCK, 1, 'sd-1-a');
    for (const fields of [{ step: '1', reason: '<script>' }, { step: '1' }, { step: '1', reason: 'gut', reader_key: 'v:x' }]) {
      expect((await b.post(`/p/${CLOCK}/reason`, fields as Record<string, string>)).status).toBe(400);
    }
    expect((await b.post(`/p/${CLOCK}/reason`, { step: '1', reason: 'gut' }, { token: 'wrong' })).status).toBe(400);
    expect((await b.post(`/p/${CLOCK}/reason`, { step: '1', reason: 'gut' }, { origin: 'https://elsewhere.test' })).status).toBe(403);
    await b.post(`/p/${CLOCK}/reason`, { step: '2', reason: 'gut' });
    await new Browser().post(`/p/${CLOCK}/reason`, { step: '1', reason: 'gut' });
    expect(await count(`SELECT COUNT(*) AS n FROM first_picks WHERE reason IS NOT NULL`)).toBe(0);
  });
});

describe('the ledger', () => {
  it('forgives one missed day in seven', () => {
    expect(rhythm(new Set(), 100)).toBe(0);
    expect(rhythm(new Set([99, 98]), 100)).toBe(2);
    expect(rhythm(new Set([100, 98, 97]), 100)).toBe(3);
    expect(rhythm(new Set([100, 98, 96]), 100)).toBe(2);
    expect(rhythm(new Set([100, 99, 98, 97, 96, 95, 93, 92, 91, 90, 89, 88, 86]), 100)).toBe(13);
    expect(rhythm(new Set([97]), 100)).toBe(0);
  });
  it('lets a reader’s own reason count over the label, and compares only with enough readers', () => {
    const mark = { leans: ['bold' as const], reason: null, same: 1, most: 15, total: 19 };
    expect(profile([mark]).map((a) => a.counts)).toEqual([[0, 1], [0, 0], [0, 0]]);
    expect(profile([{ ...mark, reason: 'risk', total: 20 }]).map((a) => a.counts)).toEqual([[1, 0], [0, 0], [0, 1]]);
    expect(profile([{ ...mark, reason: 'skip' }])[0]!.counts).toEqual([0, 1]);
    expect(choiceSchema.safeParse({ id: 'a', label: 'x', leans: ['bold', 'cautious'] }).success).toBe(false);
  });
  it('writes a card that gives away nothing but its shape', () => {
    const leans = [['bold'], ['cautious'], [], ['bold', 'improvise']] as never[];
    expect(instinct(leans)).toBe('Bold, and quick to improvise');
    expect(shareCard({ site: 'Crossleaf', edition: '#014', title: 'T', leans, agreed: 21, url: 'u' })).toBe('Crossleaf #014 — T\n◈ ◇ ○ ◈ · Agreed with 21% of readers\nMy instinct: Bold, and quick to improvise\nu');
  });
  it('is kept before signing in, moves to the account and leaves with it', async () => {
    const b = new Browser();
    await walkClock(b);
    await b.post(`/p/${CLOCK}/reason`, { step: '1', reason: 'gut' });
    // Going back from the end does not take the story away.
    await b.post(`/p/${CLOCK}/rewind`, { keep: '0' });
    expect(await b.text('/ledger')).toMatch(/Stories finished<\/dt><dd>1</);
    expect((await b.get('/ledger')).headers.get('cache-control')).toBe('no-store, private');
    await b.register('Keeper');
    for (const path of ['/ledger', '/account']) expect(await b.text(path)).toMatch(/Stories finished<\/dt><dd>1</);
    const data = JSON.parse(await b.text('/account/export.json')).content;
    expect(data.finished).toHaveLength(1);
    expect(data.firstChoices[0].reason).toBe('gut');
    await b.post('/library/clear');
    expect(await count('SELECT COUNT(*) AS n FROM finishes')).toBe(0);
    expect(await new Browser().text('/ledger')).toMatch(/Stories finished<\/dt><dd>0</);
  });
});

describe('after the ending', () => {
  it('always offers two ways on, and a Fork joined to a step just walked', async () => {
    const b = new Browser();
    await walkClock(b);
    const end = await b.text(`/p/${CLOCK}/end`);
    const next = /<nav class="next"[\s\S]*?<\/nav>/.exec(end)![0];
    expect(next.match(/<a /g)).toHaveLength(2);
    expect(next).toContain('/j/fk_seed_noclock');
    expect(next).toContain('What if it went another way?');
    expect(end).toMatch(/<form class="notice-more" method="get" action="\/create\/fork">[\s\S]*<option value="sd-2">/);
    expect((await b.get('/create/fork?from=sd-2')).headers.get('location')).toBe('/sign-in?next=%2Fcreate%2Ffork%3Ffrom%3Dsd-2');
  });
  it('keeps a signed-out request to hear about Forks, and tells the reader once', async () => {
    const b = new Browser();
    await walkClock(b);
    expect((await b.post(`/p/${CLOCK}/follow`, { on: '1' })).headers.get('location')).toBe(`/sign-in?next=${encodeURIComponent(`/p/${CLOCK}/end`)}`);
    await b.register('Follower');
    expect(await b.text(`/p/${CLOCK}/end`)).toContain('We will put new Forks of this story in your Library');

    const writer = new Browser();
    await writer.register('Writer');
    const text = (n: number) => Array(n).fill('kettle').join(' ');
    const saved = await writer.post('/create/fork', { from: 'sd-2', intent: 'submit', title: 'Another clock', stamp: 'SCENARIO', body: text(60), decision: text(30), outcome: text(30) });
    const id = /fk_\w+/.exec(saved.headers.get('location')!)![0];
    const admin = new Browser();
    await admin.register('Overseer');
    await makeAdmin('Overseer');
    await admin.post(`/moderation/junction/${id}`, { decision: 'publish', note: '' });
    expect(await b.text('/library')).toContain('There is a new Fork of ‘The Sixty-Day Clock’: ‘Another clock’.');
    expect(await count(`SELECT COUNT(*) AS n FROM notifications WHERE subject_id = ? AND kind = 'fork'`, id)).toBe(1);

    await b.post(`/p/${CLOCK}/follow`, { on: '0' });
    expect(await count('SELECT COUNT(*) AS n FROM follows')).toBe(0);
    expect((await b.post(`/p/${CLOCK}/follow`, { on: 'maybe' })).status).toBe(400);
  });
});
