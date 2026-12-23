/**
 * Progressive enhancement for the whole site. Every feature here has a plain HTML equivalent: forms post and
 * links navigate without it. This makes the transitions instant and adds shortcuts, the drawer and copying.
 */
import { hangArt } from './art/index';
import { tokenHeader } from './token';

document.documentElement.classList.add('js');

const $ = <T extends Element>(s: string, root: ParentNode = document) => root.querySelector<T>(s);
const main = () => $<HTMLElement>('main')!;
const drawer = $<HTMLDialogElement>('#drawer')!;
const drawerBody = $<HTMLElement>('[data-drawer-body]')!;
const live = $<HTMLElement>('#live')!;
const still = matchMedia('(prefers-reduced-motion: reduce)');

const announce = (text: string | undefined) => {
  if (!text) return;
  live.textContent = '';
  requestAnimationFrame(() => (live.textContent = text));
};

async function load(url: string, init?: RequestInit): Promise<{ doc: Document; url: string }> {
  const res = await fetch(url, { ...init, headers: { accept: 'text/html', ...(init?.method && tokenHeader()) }, credentials: 'same-origin' });
  if (!res.headers.get('content-type')?.includes('text/html')) throw new Error('not a page');
  return { doc: new DOMParser().parseFromString(await res.text(), 'text/html'), url: res.url };
}

/** Replaces the page's main region, moving focus and telling screen readers what has changed. */
async function show(page: { doc: Document; url: string }, push: boolean) {
  const next = page.doc.querySelector<HTMLElement>('main');
  if (!next) return location.assign(page.url);
  const swap = () => {
    main().replaceWith(document.adoptNode(next));
    document.title = page.doc.title;
  };
  if (push) history.pushState({ swap: true }, '', page.url);
  if (document.startViewTransition && !still.matches) {
    const transition = document.startViewTransition(swap);
    transition.ready.catch(() => {}); // Rejects when a quicker key press overtakes it, which is harmless.
    await transition.updateCallbackDone;
  } else swap();
  prepare(next);
  settle(next);
}

function settle(region: HTMLElement) {
  const target = $<HTMLElement>('[data-focus]', region) ?? region;
  const keep = 'keep' in region.dataset;
  target.focus({ preventScroll: true });
  if (!keep) scrollTo({ top: 0, behavior: 'instant' });
  // After a choice the text stays put. If the results or the outcome would be out of sight, scroll until the results head the page.
  else {
    const results = $('.splits', region);
    if (target.getBoundingClientRect().top <= innerHeight * 0.75 && (results ?? target).getBoundingClientRect().top >= 64) return announce(region.dataset.announce);
    (results ?? target).scrollIntoView({ block: results ? 'start' : 'center', behavior: still.matches ? 'auto' : 'smooth' });
  }
  announce(region.dataset.announce);
}

function inDrawer(page: { doc: Document }) {
  const next = page.doc.querySelector<HTMLElement>('main');
  if (!next) return false;
  drawerBody.replaceChildren(...next.childNodes);
  if (!drawer.open) drawer.showModal();
  prepare(drawerBody);
  const target = $<HTMLElement>('[data-focus]', drawerBody);
  target?.focus({ preventScroll: true });
  if ('keep' in next.dataset) target?.scrollIntoView({ block: 'nearest' });
  else drawer.scrollTop = 0;
  announce(next.dataset.announce);
  return true;
}

let busy = false;
async function go(url: string, init: RequestInit | undefined, from: Element, fallback: () => void, pressed?: Element | null) {
  if (busy) return;
  busy = true;
  pressed?.setAttribute('aria-busy', 'true');
  try {
    const page = await load(url, init);
    if (from.closest('#drawer')) inDrawer(page);
    else await show(page, true);
  } catch {
    fallback();
  } finally {
    busy = false;
    pressed?.removeAttribute('aria-busy');
  }
}

const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

document.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('a, button');
  // A click elsewhere closes the menu.
  for (const menu of document.querySelectorAll<HTMLDetailsElement>('details[data-menu][open]')) {
    if (!menu.contains(e.target as Node)) menu.open = false;
  }
  if (e.target === drawer) drawer.close();
  if (!el) return;
  // A citation points into a panel that may be closed.
  if (el instanceof HTMLAnchorElement && el.hash && el.pathname === location.pathname) reveal(el.hash);
  if (el instanceof HTMLAnchorElement && plain(e)) {
    if ('to' in el.dataset) {
      e.preventDefault();
      void pick(el.href, false);
    } else if ('swap' in el.dataset || (el.closest('#drawer') && el.pathname.startsWith('/j/') && el.origin === location.origin)) {
      e.preventDefault();
      void go(el.href, undefined, el, () => location.assign(el.href));
    } else if ('drawer' in el.dataset) {
      e.preventDefault();
      load(el.href).then((p) => inDrawer(p) || location.assign(el.href), () => location.assign(el.href));
    }
  }
  if ('shut' in el.dataset) el.closest('details')!.open = false;
  if ('help' in el.dataset) {
    el.closest('details')!.open = false;
    $<HTMLDialogElement>('#help')!.showModal();
  }
  if ('copy' in el.dataset) void copy(el, el.parentElement!.querySelector('textarea')!.value);
  if (el.dataset.copyFrom) void copy(el, document.getElementById(el.dataset.copyFrom)!.textContent!.trim());
});

function reveal(hash: string) {
  const target = document.getElementById(decodeURIComponent(hash.slice(1)));
  for (let box = target?.closest('details'); box; box = box.parentElement?.closest('details')) box.open = true;
}

async function copy(button: HTMLElement, text: string) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.parentElement!.querySelector('textarea')?.select();
    button.textContent = 'Selected. Press Ctrl or ⌘ and C';
  }
  announce(button.textContent);
  setTimeout(() => (button.textContent = label), 2400);
}

document.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement;
  const data = new FormData(form, (e as SubmitEvent).submitter);
  const body = new URLSearchParams([...data].map(([k, v]) => [k, String(v)] as [string, string]));
  if (form.closest('[data-pick]')) {
    e.preventDefault();
    clearTimeout(typing);
    void pick(`/studio/fork?${body}`, true);
  } else if ('swap' in form.dataset) {
    e.preventDefault();
    const name = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    void go(form.action, { method: 'POST', body }, form, () => {
      // Submit natively, keeping the chosen button's value.
      if (name?.name) form.append(Object.assign(document.createElement('input'), { type: 'hidden', name: name.name, value: name.value }));
      form.submit();
    }, name);
  } else if ('ai' in form.dataset) {
    e.preventDefault();
    void askAi(form);
  }
});

async function askAi(form: HTMLFormElement) {
  const button = $<HTMLButtonElement>('button', form)!;
  const out = $<HTMLElement>('[data-ai-output]', form)!;
  const label = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = 'Reading…';
  out.replaceChildren(message('This can take up to a minute.'));
  // Lets the composer save first, so that the tool reads what is on the screen.
  const waits: Promise<unknown>[] = [];
  document.dispatchEvent(new CustomEvent('cl:before-ai', { detail: waits }));
  try {
    await Promise.all(waits);
    // Read only now, because saving a new Passage is what gives it an ID.
    const body = new URLSearchParams([...new FormData(form)].map(([k, v]) => [k, String(v)] as [string, string]));
    const res = await fetch(form.action, { method: 'POST', body, headers: { accept: 'application/json', ...tokenHeader() } });
    const reply = (await res.json()) as { ok: boolean; html?: string; message?: string; aiDisclosure?: string };
    if (reply.ok && reply.html) {
      out.innerHTML = reply.html; // Built and escaped by the server.
      if (reply.aiDisclosure) document.dispatchEvent(new CustomEvent('cl:disclosure', { detail: reply.aiDisclosure }));
    } else out.replaceChildren(message(reply.message ?? 'That did not work. Please try again.'));
  } catch {
    out.replaceChildren(message('That did not work. Please check your connection and try again.'));
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = label;
  }
}
const message = (text: string) => Object.assign(document.createElement('p'), { className: 'hint', textContent: text });

// Reading comfort is applied at once and stored in the background.
$<HTMLFormElement>('[data-prefs]')?.addEventListener('change', (e) => {
  const form = (e.currentTarget as HTMLFormElement);
  const data = new FormData(form);
  const apply = () => {
    for (const key of ['theme', 'size', 'face']) document.documentElement.dataset[key] = String(data.get(key));
  };
  // A cross-fade from one look to the other, where the browser can do it.
  if (document.startViewTransition && !still.matches) document.startViewTransition(apply).ready.catch(() => {});
  else apply();
  const body = new URLSearchParams([...data].map(([k, v]) => [k, String(v)] as [string, string]));
  void fetch(form.action, { method: 'POST', body, headers: { accept: 'application/json', ...tokenHeader() }, keepalive: true }).catch(() => {});
});

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  if (e.key === 'Escape') {
    const menu = $<HTMLDetailsElement>('details[data-menu][open]');
    if (menu) {
      menu.open = false;
      $<HTMLElement>('summary', menu)!.focus();
    }
    return;
  }
  if ((e.target as Element).closest('input, textarea, select, [contenteditable]')) return;
  if ($('#help[open]')) return;
  const region: ParentNode = drawer.open ? drawerBody : main();
  const press = (s: string) => {
    const el = $<HTMLElement>(s, region);
    if (!el) return;
    e.preventDefault();
    el.click();
  };
  if (/^[1-4]$/.test(e.key)) press(`[data-key="${e.key}"]:not(:disabled)`);
  else if (e.key === 'r' || e.key === 'R') press('[data-rewind]');
  else if (e.key === 'ArrowRight') press('[data-next]');
  else if (e.key === '?') $<HTMLDialogElement>('#help')!.showModal();
  else if (e.key === '/') {
    e.preventDefault();
    const q = $<HTMLInputElement>('#q');
    if (q) q.focus();
    else location.assign('/explore#q');
  }
});

addEventListener('popstate', (e) => {
  if (drawer.open) drawer.close();
  if (location.hash && !(e.state as { swap?: boolean } | null)?.swap) return;
  load(location.href).then((p) => show(p, false), () => location.reload());
});

// The narrow-screen menu lies over the page, so it closes once focus moves on.
document.addEventListener('focusin', (e) => {
  for (const menu of document.querySelectorAll<HTMLDetailsElement>('details[data-menu][open]')) {
    if (!menu.contains(e.target as Node)) menu.open = false;
  }
});

/**
 * Choosing what a Fork branches from, without leaving the page or losing what is already written. The server draws
 * the same section either way, so this only fetches it and puts it in place.
 */
let picking = 0;
async function pick(url: string, keepBox: boolean) {
  const turn = ++picking;
  const now = $<HTMLElement>('[data-pick]')!;
  try {
    const next = (await load(url)).doc.querySelector<HTMLElement>('[data-pick]')!;
    if (turn !== picking) return;
    if (keepBox) {
      const [from, to] = [now.querySelector('.targets, form + .hint')!, next.querySelector('.targets, form + .hint')!];
      from.replaceWith(document.adoptNode(to));
      announce(`${$('[data-pick]')!.querySelectorAll('.targets li').length} found`);
    } else {
      now.replaceWith(document.adoptNode(next));
      history.replaceState(null, '', url);
      ($<HTMLElement>('input[type=search]', next) ?? next).focus({ preventScroll: true });
      announce($('.picked strong', next)?.textContent ?? 'Choose a story');
    }
  } catch {
    if (!keepBox) location.assign(url);
  }
}
let typing = 0;
document.addEventListener('input', (e) => {
  const box = e.target as HTMLInputElement;
  if (!box.matches('[data-pick] input[type=search]')) return;
  clearTimeout(typing);
  typing = window.setTimeout(() => void pick(`/studio/fork?q=${encodeURIComponent(box.value.trim())}`, true), 250);
});

/**
 * Lets things further down a page appear as the reader reaches them. Only what is out of sight at the start is ever
 * hidden, and only once this script is running, so nothing can be missing without it.
 */
const arrivals = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      arrivals.unobserve(target);
      if (target.classList.replace('veiled', 'unveiled')) continue;
      target.classList.replace('undrawn', 'drawn');
    }
  },
  { rootMargin: '0px 0px -40px' },
);
function stage(root: ParentNode) {
  if (still.matches) return;
  for (const el of root.querySelectorAll<HTMLElement>('[data-reveal], [data-draw]')) {
    if (el.getBoundingClientRect().top < innerHeight) continue;
    el.classList.add('reveal' in el.dataset ? 'veiled' : 'undrawn');
    // The second of two side by side follows the first.
    if (el.matches('.today-step, .entry:nth-child(even)')) el.classList.add('after-one');
    arrivals.observe(el);
  }
}

/** Things that need setting up each time new HTML arrives. */
function prepare(root: ParentNode) {
  hangArt(root);
  stage(root);
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  const counted = [...root.querySelectorAll<HTMLTextAreaElement>('textarea[data-count]')];
  const total = $<HTMLElement>('[data-total]', root);
  const recount = () => {
    if (!total) return;
    const n = counted.reduce((sum, t) => sum + words(t.value), 0);
    const { min, max } = total.dataset;
    total.textContent = n ? `${n} ${n === 1 ? 'word' : 'words'}${n > Number(max) ? `. Around ${max} is plenty.` : n < Number(min) ? '' : '. That is a good length.'}` : '';
  };
  for (const t of counted) t.addEventListener('input', recount);
  recount();
  for (const t of root.querySelectorAll<HTMLTextAreaElement>('textarea[data-grow]')) {
    const grow = () => {
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight + 2}px`;
    };
    t.addEventListener('input', grow);
    if (t.value) grow();
  }
}
prepare(document);
if (location.hash === '#q') $<HTMLInputElement>('#q')?.focus();
else if (location.hash) reveal(location.hash);
addEventListener('hashchange', () => reveal(location.hash));
