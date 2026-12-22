import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { Browser, count, PASSWORD, seed } from './helpers';

const SLUG = 'the-listening-stick';
const stats = (choice: string) => count('SELECT n FROM choice_stats WHERE choice_id = ?', choice);
const picks = () => count('SELECT COUNT(*) AS n FROM first_picks');
const total = () => count('SELECT SUM(n) AS n FROM choice_stats');

describe('first-visit splits', () => {
  it('counts the first committed pick and ignores Rewind, replays and double-clicks', async () => {
    const b = new Browser();
    expect((await b.choose(SLUG, 1, 'ls-1-a')).headers.get('location')).toBe(`/p/${SLUG}/1`);
    await b.choose(SLUG, 1, 'ls-1-a');
    expect(await stats('ls-1-a')).toBe(1);

    await b.post(`/p/${SLUG}/rewind`, { keep: '0' });
    await b.choose(SLUG, 1, 'ls-1-b');
    expect(await stats('ls-1-a')).toBe(1);
    expect(await stats('ls-1-b')).toBe(0);
    expect(await picks()).toBe(1);

    const page = await b.text(`/p/${SLUG}/1`);
    expect(page).toContain('n = 181 first visits, of which 180 illustrative seed');
    expect(page).toContain('Nobody loses a drop');
    expect(await b.text('/j/ls-1/o/2')).not.toMatch(/\d+% of [\d,]+ first-time readers[^,]/);
    // The same Junction met on its own page is still the same Junction.
    await b.post('/j/ls-1/choose', { choice: 'ls-1-c' });
    expect(await total()).toBe(1);
  });

  it('counts different readers separately', async () => {
    for (const choice of ['ls-1-a', 'ls-1-a', 'ls-1-c']) await new Browser().choose(SLUG, 1, choice);
    expect(await stats('ls-1-a')).toBe(2);
    expect(await stats('ls-1-c')).toBe(1);
  });

  it('holds back the outcomes until a choice is made', async () => {
    const page = await new Browser().text(`/p/${SLUG}/1`);
    expect(page).toContain('Shut the streets off in turn');
    expect(page).not.toContain('falls off a ledge');
    expect(page).not.toContain('first visits');
  });

  it('sets no cookie for somebody who only reads', async () => {
    const b = new Browser();
    for (const path of ['/', `/p/${SLUG}`, `/p/${SLUG}/1`, '/j/ls-1', '/explore', '/charter']) {
      await b.get(path);
      expect(b.setCookies).toEqual([]);
    }
    expect(await count('SELECT COUNT(*) AS n FROM visitors')).toBe(0);
  });

  it('refuses a closed choice and a choice from somewhere else', async () => {
    const b = new Browser();
    await b.choose(SLUG, 1, 'ls-1-b');
    await b.choose(SLUG, 2, 'ls-3-c');
    await b.choose(SLUG, 2, 'wr-1-a');
    expect(await picks()).toBe(1);
  });

  it('walks to the end, summarises the path and offers a shareable one', async () => {
    const b = new Browser();
    for (const [i, c] of ['ls-1-a', 'ls-2-a', 'ls-3-b', 'ls-5-b', 'ls-6-b'].entries()) await b.choose(SLUG, i + 1, c);
    const end = await b.text(`/p/${SLUG}/end`);
    expect(end).toContain(`/p/${SLUG}/path/1-1-2-2-2`);
    // Nowhere on the page, or in the text it offers to copy, does a seed figure pass as a reader.
    for (const [quoted] of end.matchAll(/\d+% of [\d,]+[^<]*/g)) expect(quoted).toContain('illustrative');
    expect((await new Browser().get(`/p/${SLUG}/path/1-1-2-2-2`)).status).toBe(200);
    expect((await new Browser().get(`/p/${SLUG}/path/9`)).status).toBe(404);
    expect(await count('SELECT COUNT(*) AS n FROM runs WHERE completed_at IS NOT NULL')).toBe(1);
  });

  it('leaves real counts alone when the seed is applied again', async () => {
    await new Browser().choose(SLUG, 1, 'ls-1-a');
    await seed();
    expect(await stats('ls-1-a')).toBe(1);
    expect(await count(`SELECT seed_n AS n FROM choice_stats WHERE choice_id = 'ls-1-a'`)).toBe(71);
  });

  it('takes a reader out of the splits when they clear their history', async () => {
    const b = new Browser();
    await b.choose(SLUG, 1, 'ls-1-a');
    await b.post('/library/clear');
    expect(await stats('ls-1-a')).toBe(0);
    await b.choose(SLUG, 1, 'ls-1-b');
    expect(await total()).toBe(1);
  });
});

describe('merging an anonymous reader into an account', () => {
  it('moves the walk and the picks on registering, without counting twice', async () => {
    const b = new Browser();
    await b.choose(SLUG, 1, 'ls-1-a');
    await b.choose(SLUG, 2, 'ls-2-b');
    await b.register('merger');
    expect(await total()).toBe(2);
    expect(await count(`SELECT COUNT(*) AS n FROM first_picks WHERE reader_key LIKE 'u:%'`)).toBe(2);
    expect(await count('SELECT COUNT(*) AS n FROM visitors')).toBe(0);
    expect([...b.jar.keys()].some((k) => k.includes('run_token'))).toBe(false);
    expect(await b.text(`/p/${SLUG}/3`)).toContain('Two sounds');
  });

  it('keeps the earlier pick where both have chosen, and removes the later from the splits', async () => {
    const first = new Browser();
    await first.register('twice-over');
    await first.choose(SLUG, 1, 'ls-1-a');
    await env.DB.prepare('UPDATE first_picks SET created_at = created_at - 5000').run();

    const second = new Browser();
    await second.choose(SLUG, 1, 'ls-1-b');
    await second.choose(SLUG, 2, 'ls-3-a');
    expect(await total()).toBe(3);
    expect((await second.post('/sign-in', { handle: 'twice-over', password: PASSWORD })).status).toBe(303);
    expect(await stats('ls-1-a')).toBe(1);
    expect(await stats('ls-1-b')).toBe(0);
    expect(await stats('ls-3-a')).toBe(1);
    expect(await total()).toBe(await picks());
  });

  it('prefers the anonymous pick when that one came first', async () => {
    const anonymous = new Browser();
    await anonymous.choose(SLUG, 1, 'ls-1-c');
    await env.DB.prepare('UPDATE first_picks SET created_at = created_at - 5000').run();
    const other = new Browser();
    await other.register('later-on');
    await other.choose(SLUG, 1, 'ls-1-a');
    await anonymous.post('/sign-in', { handle: 'later-on', password: PASSWORD });
    expect([await stats('ls-1-c'), await stats('ls-1-a')]).toEqual([1, 0]);
  });
});

describe('sample testimony', () => {
  it('is marked as illustrative wherever its stamp is shown', async () => {
    const b = new Browser();
    for (const path of ['/', '/j/fk_seed_metre', '/j/ls-5', '/explore?q=instalments', '/explore']) {
      const shown = (await b.text(path)).replace(/<(select|title)[\s\S]*?<\/\1>/g, '').match(/LIVED REPORT[^<]{0,16}/g) ?? [];
      for (const text of shown) expect(`${path}: ${text}`).toContain('(illustrative)');
    }
    expect(await b.text('/j/fk_seed_metre')).toContain('LIVED REPORT (illustrative)');
  });
});

describe('Forks and backlinks', () => {
  it('shows every edge from both ends', async () => {
    const b = new Browser();
    const parent = await b.text('/j/ls-5');
    expect(parent).toContain('/j/fk_seed_metre');
    expect(parent).toContain('/j/bs-6');
    expect(await b.text('/j/fk_seed_metre')).toContain('/j/ls-5');
    expect(await b.text('/j/bs-6')).toContain('/j/ls-5');
    expect(await b.text('/j/fk_seed_loggers')).toContain('/j/fk_seed_dry');
  });

  it('has no dead internal link anywhere a reader can go', async () => {
    const b = new Browser();
    const seen = new Set(['/']);
    const broken: string[] = [];
    for (const path of seen) {
      const res = await b.get(path);
      if (res.status >= 400) broken.push(`${res.status} ${path}`);
      if (!res.headers.get('content-type')?.includes('html')) continue;
      for (const [, href] of (await res.text()).matchAll(/href="(\/[^"#]*)/g)) {
        const link = href!.replaceAll('&amp;', '&');
        if (!link.startsWith('/assets/') && link !== '/favicon.svg') seen.add(link);
      }
    }
    expect(broken).toEqual([]);
    expect(seen.size).toBeGreaterThan(60);
  });
});
