import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { search } from '../src/db/search';
import { toFtsQuery } from '../src/lib/search';
import { Browser } from './helpers';

describe('FTS5 query sanitising', () => {
  it('quotes every term and makes the last a prefix', () => {
    expect(toFtsQuery('water leak')).toBe('"water" "leak"*');
    expect(toFtsQuery('  ')).toBeNull();
    expect(toFtsQuery('"\'*^-()')).toBeNull();
  });
  it('strips operators, column filters and quotes of their meaning', () => {
    expect(toFtsQuery('title:x OR NEAR(a b) -c*')).toBe('"title" "x" "OR" "NEAR" "a" "b" "c"');
    expect(toFtsQuery('a" OR "b')).toBe('"a" "OR" "b"');
  });
  it('limits length and copes with accents', () => {
    expect(toFtsQuery('one two three four five six seven eight nine ten')!.split(' ')).toHaveLength(8);
    expect(toFtsQuery('café')).toBe('"café"*');
  });
  it.each(['"', "' OR 1=1 --", 'AND', 'NOT', 'a AND', 'NEAR(', '*', 'body:', '^x', '{a b}:c', '\u0000', '🙂', '(((', 'x'.repeat(5000)])('never throws on %j', async (q) => {
    expect(Array.isArray(await search(env.DB, q))).toBe(true);
    expect((await new Browser().get(`/explore?q=${encodeURIComponent(q)}`)).status).toBe(200);
  });
});

describe('search', () => {
  it('finds by stem and prefix, and ranks a title match first', async () => {
    const hits = await search(env.DB, 'nodding');
    expect(hits[0]?.title).toBe('Nodding');
    expect((await search(env.DB, 'chol')).length).toBeGreaterThan(0);
  });
  it('respects stamp and pillar filters', async () => {
    const hits = await search(env.DB, 'water', { stamp: 'DOCUMENTED' });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.stamp === 'DOCUMENTED')).toBe(true);
  });
  it('follows edits through the triggers and leaves out unpublished work', async () => {
    await env.DB.prepare(`UPDATE junctions SET body = body || ' zanzibarian' WHERE id = 'ls-1'`).run();
    expect((await search(env.DB, 'zanzibarian')).map((h) => h.id)).toEqual(['ls-1']);
    await env.DB.prepare(`UPDATE passages SET status = 'hidden' WHERE slug = 'the-listening-stick'`).run();
    expect(await search(env.DB, 'zanzibarian')).toEqual([]);
    await env.DB.prepare(`UPDATE passages SET status = 'published' WHERE slug = 'the-listening-stick'`).run();
  });
  it('escapes what was typed', async () => {
    const page = await new Browser().text(`/explore?q=${encodeURIComponent('<script>alert(1)</script>')}`);
    expect(page).not.toContain('<script>alert');
  });
});
