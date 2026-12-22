/**
 * Paints the one illustration on the site, in its frame on the front page. Its colours come from the --print tokens in
 * the stylesheet, so it always matches the page around it. It moves a little, and only while it can be seen, motion is
 * welcome and nobody has paused it.
 */
import { develop, Field, type Plates } from './field';
import { HERO, paintHero, stirHero } from './hero';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const darkSystem = matchMedia('(prefers-color-scheme: dark)');
const TICK = 140;

function palette(el: Element): { plates: Plates; night: boolean } {
  const css = getComputedStyle(el);
  const read = (name: string) => {
    const hex = css.getPropertyValue(`--print-${name}`).trim();
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  };
  const [dark, light] = [read('dark'), read('light')];
  return {
    plates: { black: [dark, read('grey-1'), read('grey-2'), light], blue: [dark, read('blue-1'), read('blue-2'), light] },
    night: css.getPropertyValue('--night').trim() === '1',
  };
}

function print(canvas: HTMLCanvasElement, f: Field, plates: Plates) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(f.w, f.h);
  develop(f, plates, image.data);
  ctx.putImageData(image, 0, 0);
}

let stopHero = () => {};
let paused = false;
function hangHero(canvas: HTMLCanvasElement) {
  stopHero();
  const { plates, night } = palette(canvas);
  const fixed = new Field(HERO.w, HERO.h);
  const frame = new Field(HERO.w, HERO.h);
  paintHero(fixed, night);
  let t = 0;
  let timer = 0;
  const draw = () => {
    frame.copy(fixed);
    stirHero(frame, fixed, t, night);
    print(canvas, frame, plates);
  };
  draw();
  const button = document.querySelector<HTMLButtonElement>('[data-motion]');
  let seen = false;
  const sync = () => {
    const run = seen && !document.hidden && !still.matches && !paused;
    clearInterval(timer);
    if (run) {
      timer = window.setInterval(() => {
        t++;
        draw();
      }, TICK);
    }
    if (button) {
      button.hidden = still.matches;
      button.textContent = paused ? 'Resume motion' : 'Pause motion';
    }
  };
  const press = () => {
    paused = !paused;
    sync();
  };
  const watcher = new IntersectionObserver(([entry]) => {
    seen = !!entry?.isIntersecting;
    sync();
  });
  watcher.observe(canvas);
  button?.addEventListener('click', press);
  document.addEventListener('visibilitychange', sync);
  still.addEventListener('change', sync);
  stopHero = () => {
    clearInterval(timer);
    watcher.disconnect();
    button?.removeEventListener('click', press);
    document.removeEventListener('visibilitychange', sync);
    still.removeEventListener('change', sync);
  };
  sync();
}

/** Paints the front page's illustration, if this is the front page. */
export function hangArt(root: ParentNode) {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas[data-art]');
  if (canvas) hangHero(canvas);
}

// Paper and Ink are different prints of the same scene.
new MutationObserver(() => hangArt(document)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
darkSystem.addEventListener('change', () => hangArt(document));
