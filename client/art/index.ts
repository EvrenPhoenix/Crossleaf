/**
 * Paints the one illustration on the site, in its frame on the front page. Its colours come from the --print tokens in
 * the stylesheet, so it always matches the page around it. It moves a little, and only while it can be seen, motion is
 * welcome and nobody has paused it.
 */
import { develop, Field, GOLD, LAND, type Plates, SKY } from './field';
import { paintHero, stirHero } from './hero';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const darkSystem = matchMedia('(prefers-color-scheme: dark)');
const TICK = 140;
/** How far the picture may slide inside its frame as the page scrolls, in CSS pixels. The stylesheet does the sliding. */
const SLACK = 24;

function palette(el: Element): { plates: Plates; night: boolean } {
  const css = getComputedStyle(el);
  const read = (name: string) => {
    const hex = css.getPropertyValue(`--print-${name}`).trim();
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  };
  const [dark, mist, light] = [read('dark'), read('mist'), read('light')];
  return {
    plates: {
      [LAND]: [dark, read('land'), mist, light],
      [SKY]: [dark, read('sky-1'), read('sky-2'), mist, light],
      [GOLD]: [dark, read('gold-1'), read('gold-2'), light],
    },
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

/**
 * Fits the drawing to its frame. Each of its cells covers two or three whole pixels, whatever the screen, and the
 * scene is drawn afresh for the size it gets instead of being stretched.
 */
function fit(canvas: HTMLCanvasElement) {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement!;
  const cell = w > 580 ? 3 : 2;
  const [cols, rows] = [Math.ceil(w / cell), Math.ceil((h + SLACK) / cell)];
  Object.assign(canvas, { width: cols, height: rows });
  Object.assign(canvas.style, { width: `${cols * cell}px`, height: `${rows * cell}px`, left: `${Math.floor((w - cols * cell) / 2)}px` });
  return [cols, rows] as const;
}

let stopHero = () => {};
let paused = false;
function hangHero(canvas: HTMLCanvasElement) {
  stopHero();
  const { plates, night } = palette(canvas);
  const size = fit(canvas);
  const fixed = new Field(...size);
  const frame = new Field(...size);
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
  let wide = canvas.parentElement!.clientWidth;
  const resized = new ResizeObserver(() => {
    if (canvas.parentElement!.clientWidth === wide) return;
    wide = canvas.parentElement!.clientWidth;
    hangHero(canvas);
  });
  resized.observe(canvas.parentElement!);
  button?.addEventListener('click', press);
  document.addEventListener('visibilitychange', sync);
  still.addEventListener('change', sync);
  stopHero = () => {
    clearInterval(timer);
    watcher.disconnect();
    resized.disconnect();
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
