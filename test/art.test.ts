import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { develop, Field, GOLD, type Ink, LAND, type Plates, SKY } from '../client/art/field';
import { HERO, paintHero, stirHero, TOP } from '../client/art/hero';
import { Browser } from './helpers';

// Eighteen colours, numbered from 1: six for land, eight for sky and water, four for lamplight.
const ramp = (from: number, ink: Ink) => Array.from({ length: TOP[ink] + 1 }, (_, i) => [from + i, 0, 0]);
const plates: Plates = { [LAND]: ramp(1, LAND), [SKY]: ramp(7, SKY), [GOLD]: ramp(15, GOLD) };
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
  it('uses only the colours it is given, and is another print of the same scene in Ink', () => {
    for (const night of [false, true]) {
      const px = drawn(night);
      for (let i = 0; i < px.length; i += 4) {
        expect(px[i]).toBeGreaterThanOrEqual(1);
        expect(px[i]).toBeLessThanOrEqual(18);
        expect(px[i + 3]).toBe(255);
      }
      expect(drawn(night)).toEqual(px);
    }
    expect(drawn(false)).not.toEqual(drawn(true));
  });

  it('is cropped to a smaller frame and never shrunk', () => {
    const [whole, part] = [new Field(HERO.w, HERO.h), new Field(200, 180, 32, 24)];
    for (const f of [whole, part]) paintHero(f, true);
    for (const [x, y] of [[106, 46], [199, 60], [126, 170], [60, 125]] as const) {
      expect(part.tone[part.cell(x, y)]).toBe(whole.tone[whole.cell(x, y)]);
      expect(part.ink[part.cell(x, y)]).toBe(whole.ink[whole.cell(x, y)]);
    }
    expect(part.cell(10, 10)).toBe(-1);
  });
  it('has a ramp of the right length for every ink, in every theme', () => {
    for (const [name, ink] of [['land', LAND], ['sky', SKY], ['gold', GOLD]] as const) {
      const ramps = [...env.TEST_TOKENS.matchAll(new RegExp(`--print-${name}: ([^;]+);`, 'g'))];
      expect(ramps.length).toBe(2);
      for (const [, list] of ramps) expect(list!.split(' ').length, name).toBe(TOP[ink] + 1);
    }
  });

  it('keeps to eight colours in each theme', () => {
    const lists = [...env.TEST_TOKENS.matchAll(/--print-(?:land|sky|gold): ([^;]+);/g)].map(([, list]) => list!.split(' '));
    for (const theme of [lists.slice(0, 3), lists.slice(3)]) expect(new Set(theme.flat()).size).toBeLessThanOrEqual(8);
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
    for (const path of ['/', '/today', '/explore', '/explore?q=zzzz', '/p/the-listening-stick', '/p/the-listening-stick/1', '/j/fk_seed_metre', '/library', '/create', '/sign-in', '/register', '/recover', '/charter', '/nowhere']) {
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

  it('leads back to the front page from the brand, and marks no page as a dead end', async () => {
    const b = new Browser();
    for (const path of ['/', '/today', '/explore', '/create', '/sign-in', '/p/the-listening-stick/1', '/nowhere']) {
      expect(await b.text(path), path).toMatch(/<a class="brand" href="\/"/);
    }
  });
});

describe('the front page', () => {
  it('is one screen with nothing under it', async () => {
    const html = await new Browser().text('/');
    for (const text of ['What would you have done?', 'Start reading', '<p class="meta">Edition #', 'data-art', 'class="starter"']) expect(html).toContain(text);
    for (const text of ['<footer', 'class="links"', 'class="entries', 'data-swap', '<h2 class="eyebrow']) expect(html).not.toContain(text);
    expect(env.TEST_CSS).toMatch(/\.starter \{ height: 100dvh; max-height: 100dvh; min-height: 0; overflow: hidden; \}/);
  });

  it('opens straight on to today’s story, where a visitor can choose without signing in', async () => {
    const b = new Browser();
    expect(await b.text('/')).toContain('<a class="btn primary" href="/today">');
    const html = await b.text('/today');
    expect(html).toContain('Today’s Crossroads');
    expect(html).toMatch(/<time>\d{1,2} [A-Z][a-z]+ \d{4}<\/time>/);
    expect(html).toMatch(/Step 1 of \d/);
    const [, slug] = html.match(/action="\/p\/([a-z0-9-]+)\/choose"/)!;
    const [, choice] = html.match(/name="choice" value="([^"]+)"/)!;
    const res = await b.post(`/p/${slug}/choose`, { step: '1', choice: choice! });
    expect(res.headers.get('location')).toBe(`/p/${slug}/1`);
    // After a choice: what was chosen, what came of it and the way on. The text just read is folded away, not repeated in full.
    const after = await b.text(`/p/${slug}/1`);
    expect(after).toContain('Your choice');
    expect(after).toMatch(/<details class="fold again"><summary>Read this step again<\/summary><div class="prose">/);
    expect(after).toMatch(/<div class="actions">[\s\S]*Choose again[\s\S]*data-next[^>]*>Continue</);
    expect(after).not.toMatch(/data-keep|data-focus="false"/);
    expect(after.match(/<main[\s\S]*<\/main>/)![0].match(/data-focus/g)).toHaveLength(1);
    // Coming back finds the place again, and the end of the story when there is no step left.
    expect(await b.text('/today')).toMatch(/Step 2 of \d/);
    for (let step = 2; step < 12; step++) {
      const open = (await b.text('/today')).match(/name="choice" value="([^"]+)"/);
      if (!open) break;
      await b.post(`/p/${slug}/choose`, { step: String(step), choice: open[1]! });
    }
    const done = await b.text('/today');
    expect(done.includes('You have finished today’s story') || done.includes(`href="/p/${slug}/end"`)).toBe(true);
  });

  it('still answers at the old addresses', async () => {
    const b = new Browser();
    for (const [from, to] of [['/studio', '/create'], ['/studio/fork?from=ls-3&choice=2', '/create/fork?from=ls-3&choice=2'], ['/studio/passage/ps_x', '/create/passage/ps_x']] as const) {
      const res = await b.get(from);
      expect([res.status, res.headers.get('location')]).toEqual([301, to]);
    }
  });
});
