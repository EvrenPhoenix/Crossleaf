import { describe, expect, it } from 'vitest';
import { develop, Field, type Plates } from '../client/art/field';
import { HERO, paintHero, stirHero } from '../client/art/hero';
import { SMALL, VIGNETTES } from '../client/art/vignettes';
import { emblemPath } from '../src/lib/emblem';
import { sceneOf } from '../src/views/parts';
import { Browser } from './helpers';

const plates: Plates = {
  black: [[1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4]],
  blue: [[1, 1, 1], [5, 5, 5], [6, 6, 6], [4, 4, 4]],
};
const printed = (f: Field) => {
  const out = new Uint8ClampedArray(f.w * f.h * 4);
  develop(f, plates, out);
  return out;
};
const small = (name: string, night: boolean) => {
  const f = new Field(SMALL.w, SMALL.h);
  VIGNETTES[name]!(f, night);
  return printed(f);
};

describe('pixel prints', () => {
  it('uses only the six colours it is given, opaque throughout', () => {
    for (const name of Object.keys(VIGNETTES)) {
      for (const night of [false, true]) {
        const px = small(name, night);
        const colours = new Set<number>();
        for (let i = 0; i < px.length; i += 4) {
          colours.add(px[i]!);
          expect(px[i + 3]).toBe(255);
        }
        expect(colours.size, name).toBeGreaterThan(3);
        expect(Math.max(...colours), name).toBeLessThanOrEqual(6);
      }
    }
  });

  it('draws the same scene every time, and a different one for Ink', () => {
    for (const name of Object.keys(VIGNETTES)) {
      expect(small(name, false)).toEqual(small(name, false));
      expect(small(name, false)).not.toEqual(small(name, true));
    }
  });

  it('moves a little in the front page scene and never touches the original', () => {
    const still = new Field(HERO.w, HERO.h);
    paintHero(still, true);
    const before = printed(still);
    const at = (t: number) => {
      const f = new Field(HERO.w, HERO.h);
      f.copy(still);
      stirHero(f, still, t, true);
      return printed(f);
    };
    const [a, b] = [at(1), at(9)];
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i]) changed++;
    expect(changed).toBeGreaterThan(20);
    expect(changed / (HERO.w * HERO.h)).toBeLessThan(0.05);
    expect(printed(still)).toEqual(before);
  });

  it('has a scene for every entry and a mark in two inks', () => {
    for (const slug of ['the-listening-stick', 'broad-street-september-1854', 'the-last-sailing', 'words-in-the-room', 'the-sixty-day-clock', 'anything-else']) {
      expect(VIGNETTES).toHaveProperty(sceneOf(slug));
    }
    for (const mark of ['a', '#'] as const) expect(emblemPath(mark)).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
  });
});

describe('the new interface', () => {
  it('never offers more than one primary button, and draws only scenes that exist', async () => {
    const b = new Browser();
    for (const path of ['/', '/explore', '/explore?q=zzzz', '/p/the-listening-stick', '/p/the-listening-stick/1', '/j/fk_seed_metre', '/library', '/studio', '/sign-in', '/register', '/recover', '/charter', '/nowhere']) {
      // The recovery key step takes the place of the form before it, and is hidden until then.
      const html = (await b.text(path)).replace(/<section data-key-panel[\s\S]*?<\/section>/, '');
      expect((html.match(/class="btn primary"/g) ?? []).length, path).toBeLessThanOrEqual(1);
      for (const [, scene] of html.matchAll(/data-art="([^"]+)"/g)) if (scene !== 'hero') expect(VIGNETTES, path).toHaveProperty(scene!);
      expect(html, path).not.toContain('<img');
    }
  });

  it('keeps the hooks that the browser scripts look for', async () => {
    const b = new Browser();
    const html = await b.text('/register');
    for (const hook of ['data-site', 'data-key-panel', 'data-key-save', 'data-key-check', 'data-availability', 'data-before-key', 'id="live"', 'id="drawer"', 'data-drawer-body', 'data-prefs', 'data-menu']) expect(html, hook).toContain(hook);
  });

  it('opens on the hero and lets anyone start today’s reading', async () => {
    const b = new Browser();
    const html = await b.text('/');
    for (const text of ['Start exploring', 'Today’s Crossroads', 'data-art="hero"']) expect(html).toContain(text);
    const start = html.match(/href="(\/p\/[a-z0-9-]+\/1)">Start reading/)?.[1];
    expect(start).toBeDefined();
    expect(await b.text(start!)).toContain('data-key="1"');
  });
});
