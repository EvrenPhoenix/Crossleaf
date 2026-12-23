import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { develop, Field, GOLD, LAND, type Plates, SKY } from '../client/art/field';
import { HERO, paintHero, stirHero } from '../client/art/hero';
import { Browser } from './helpers';

const plates: Plates = {
  [LAND]: [[1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4]],
  [SKY]: [[1, 1, 1], [5, 5, 5], [6, 6, 6], [3, 3, 3], [4, 4, 4]],
  [GOLD]: [[1, 1, 1], [7, 7, 7], [8, 8, 8], [4, 4, 4]],
};
const printed = (f: Field) => {
  const out = new Uint8ClampedArray(f.w * f.h * 4);
  develop(f, plates, out);
  return out;
};

describe('the front page illustration', () => {
  const drawn = (night: boolean) => {
    const f = new Field(HERO.w, HERO.h);
    paintHero(f, night);
    return printed(f);
  };
  it('uses only the eight colours it is given, and is another print of the same scene in Ink', () => {
    for (const night of [false, true]) {
      const px = drawn(night);
      for (let i = 0; i < px.length; i += 4) {
        expect(px[i]).toBeLessThanOrEqual(8);
        expect(px[i + 3]).toBe(255);
      }
      expect(drawn(night)).toEqual(px);
    }
    expect(drawn(false)).not.toEqual(drawn(true));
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
});

describe('movement', () => {
  const css = env.TEST_CSS;
  it('only ever changes transform, opacity and clip-path', () => {
    // Showing and hiding a dialog or a menu is a switch and not a movement, so those three are allowed as well.
    const allowed = /^(transform|opacity|clip-path|display|overlay|content-visibility)$/;
    for (const [, list] of css.matchAll(/transition:([^;}]+)/g)) {
      for (const one of list!.replace(/\([^)]*\)/g, '').split(',')) expect(one.trim().split(/\s/)[0], one).toMatch(allowed);
    }
    for (const [, body] of css.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})+)/g)) {
      for (const [, property] of body!.matchAll(/([\w-]+):/g)) expect(property).toMatch(allowed);
    }
  });
  it('stops altogether for readers who ask for less of it', () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s+\*, ::before, ::after, ::backdrop \{ transition-duration: 0s !important;/);
  });
});

describe('every page', () => {
  it('never offers more than one primary button, and keeps pixel artwork to the front page', async () => {
    const b = new Browser();
    for (const path of ['/', '/explore', '/explore?q=zzzz', '/p/the-listening-stick', '/p/the-listening-stick/1', '/j/fk_seed_metre', '/library', '/studio', '/sign-in', '/register', '/recover', '/charter', '/nowhere']) {
      // The recovery key step takes the place of the form before it, and is hidden until then.
      const html = (await b.text(path)).replace(/<section data-key-panel[\s\S]*?<\/section>/, '');
      expect((html.match(/class="btn primary"/g) ?? []).length, path).toBeLessThanOrEqual(1);
      expect((html.match(/<canvas/g) ?? []).length, path).toBe(path === '/' ? 1 : 0);
      expect(html, path).not.toMatch(/<img|crispEdges|pixelated/);
      // Words from inside the machinery have no place on a page.
      expect(html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' '), path).not.toMatch(/\bJunctions?\b|\bLIVED REPORT\b|\bDOCUMENTED\b|\bSCENARIO\b|\bstandfirst\b/);
    }
  });

  it('keeps the hooks that the browser scripts look for', async () => {
    const b = new Browser();
    const html = await b.text('/register');
    for (const hook of ['data-site', 'data-key-panel', 'data-key-save', 'data-key-check', 'data-availability', 'data-before-key', 'id="live"', 'id="drawer"', 'data-drawer-body', 'data-prefs', 'data-menu']) expect(html, hook).toContain(hook);
  });

  it('lets a visitor decide something real from the front page, without signing in', async () => {
    const b = new Browser();
    const html = await b.text('/');
    for (const text of ['Start reading', 'Today’s Crossroads', 'data-art="hero"']) expect(html).toContain(text);
    const [, action] = html.match(/action="(\/p\/[a-z0-9-]+\/choose)"/)!;
    const [, choice] = html.match(/name="choice" value="([^"]+)"/)!;
    const res = await b.post(action!, { step: '1', choice: choice! });
    expect(res.status).toBe(303);
    expect(await b.text(res.headers.get('location')!)).toContain('Your choice');
    // Coming back finds the place again.
    expect(await b.text('/')).toContain('Carry on reading');
  });
});
