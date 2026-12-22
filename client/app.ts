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
  if (!keep) scrollTo({ top: 0 });
  // After a choice the text stays put; scroll only if the outcome would be out of sight.
  else if (target.getBoundingClientRect().top > innerHeight * 0.75) {
    target.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' });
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
    if ('swap' in el.dataset || (el.closest('#drawer') && el.pathname.startsWith('/j/') && el.origin === location.origin)) {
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
  if ('swap' in form.dataset) {
    e.preventDefault();
    const name = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    void go(form.action, { method: 'POST', body }, form, () => {
      // Submit natively, keeping the chosen button's value.
      if (name?.name) form.append(Object.assign(document.createElement('input'), { type: 'hidden', name: name.name, value: name.value }));
      form.submit();
    }, name);
  } else if ('ai' in form.dataset) {
    e.preventDefault();
    void askAi(form, body);
  }
});

async function askAi(form: HTMLFormElement, body: URLSearchParams) {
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
  for (const key of ['theme', 'size', 'face']) document.documentElement.dataset[key] = String(data.get(key));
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

/** Things that need setting up each time new HTML arrives. */
function prepare(root: ParentNode) {
  hangArt(root);
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  const counted = [...root.querySelectorAll<HTMLTextAreaElement>('textarea[data-count]')];
  const total = $<HTMLElement>('[data-total]', root);
  const recount = () => {
    if (!total) return;
    const n = counted.reduce((sum, t) => sum + words(t.value), 0);
    const { min, max } = total.dataset;
    total.textContent = n ? `${n} words so far. Aim for ${min} to ${max} across the three boxes.` : `Aim for ${min} to ${max} words across the three boxes.`;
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
