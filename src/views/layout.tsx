import type { Child } from 'hono/jsx';
import type { Ctx } from '../context';
import { csrfToken, withTokens } from '../csrf';
import { REPOSITORY, TAGLINE } from '../config';
import { assets } from '../generated/assets';

export interface PageOptions {
  title?: string;
  description?: string;
  /** Path of the canonical page, such as '/p/slug'. Defaults to the current path. */
  canonical?: string;
  noindex?: boolean;
  section?: 'read' | 'explore' | 'library' | 'studio' | 'account';
  /** Spoken by screen readers after an in-page transition. */
  announce?: string;
  /** Leaves the scroll position alone after an in-page transition. */
  keepScroll?: boolean;
  /** Pages for getting something done rather than for reading: headings are set in the sans face. */
  plain?: boolean;
  script?: 'auth' | 'composer';
  status?: 200 | 400 | 403 | 404 | 409 | 422 | 429 | 500;
}

export async function page(c: Ctx, o: PageOptions, children: Child) {
  const { name, origin } = c.get('site');
  const prefs = c.get('prefs');
  const user = c.get('user');
  const path = new URL(c.req.url).pathname;
  const title = o.title ? `${o.title} · ${name}` : `${name}: ${TAGLINE.replace(/\.$/, '')}`;
  const description = o.description ?? `${TAGLINE} Text only, no account needed to read.`;
  const canonical = `${origin}${o.canonical ?? path}`;
  const nonce = c.get('nonce');
  const token = await csrfToken(c);
  const current = (id: string) => (o.section === id ? 'page' : undefined);
  const tree = (
    <html lang="en-GB" data-theme={prefs.theme} data-size={prefs.size} data-face={prefs.face}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta name="color-scheme" content={prefs.theme === 'ink' ? 'dark' : prefs.theme === 'paper' ? 'light' : 'light dark'} />
        {prefs.theme !== 'ink' && (
          <meta name="theme-color" content="#f6f7f4" media={prefs.theme === 'auto' ? '(prefers-color-scheme: light)' : undefined} />
        )}
        {prefs.theme !== 'paper' && (
          <meta name="theme-color" content="#131816" media={prefs.theme === 'auto' ? '(prefers-color-scheme: dark)' : undefined} />
        )}
        {o.noindex ? <meta name="robots" content="noindex" /> : <link rel="canonical" href={canonical} />}
        <meta property="og:site_name" content={name} />
        <meta property="og:title" content={o.title ?? name} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={canonical} />
        <meta property="og:type" content="article" />
        <meta property="og:locale" content="en_GB" />
        <meta name="twitter:card" content="summary" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="alternate" type="application/atom+xml" title={`${name}: new Passages`} href="/feed.xml" />
        <link rel="preload" href={assets.serif} as="font" type="font/woff2" crossorigin="anonymous" />
        <meta name="csrf-token" content={token} />
        <link rel="stylesheet" href={assets.css} nonce={nonce} />
        <script type="module" src={assets.app} nonce={nonce}></script>
        {o.script && <script type="module" src={assets[o.script]} nonce={nonce}></script>}
      </head>
      <body>
        <a class="skip" href="#main">Skip to the text</a>
        <header class="top">
          <a class="wordmark" href="/" aria-current={current('read')}>{name}</a>
          <nav aria-label="Main">
            <a href="/explore" aria-current={current('explore')}>Explore</a>
            <a class="roomy" href="/library" aria-current={current('library')}>Library</a>
            <a class="roomy" href="/studio" aria-current={current('studio')}>Studio</a>
            {!user && <a href="/sign-in" aria-current={current('account')}>Sign in</a>}
          </nav>
          <details class="menu" data-menu>
            <summary>Menu</summary>
            <div class="menu-body">
              <nav aria-label="More">
                <a class="slim" href="/library" aria-current={current('library')}>Library</a>
                <a class="slim" href="/studio" aria-current={current('studio')}>Studio</a>
                <a href="/account" aria-current={user ? current('account') : undefined}>Your account{user && <span class="n"> @{user.handle}</span>}</a>
                {user?.role === 'admin' && <a href="/moderation">Moderation desk</a>}
                <button type="button" class="link" data-help data-js>Keyboard shortcuts</button>
              </nav>
              <form method="post" action="/prefs" data-prefs>
                <input type="hidden" name="return" value={path} />
                <PrefGroup legend="Theme" name="theme" value={prefs.theme} options={[['auto', 'System'], ['paper', 'Light'], ['ink', 'Dark']]} />
                <PrefGroup legend="Text size" name="size" value={prefs.size} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Largest']]} />
                <PrefGroup legend="Typeface for reading" name="face" value={prefs.face} options={[['serif', 'Serif'], ['sans', 'Sans']]} />
                <button class="button" data-nojs>Apply</button>
              </form>
              {user && <form method="post" action="/sign-out"><button class="link">Sign out</button></form>}
            </div>
          </details>
        </header>
        <main id="main" class={o.plain ? 'plain-page' : undefined} tabindex={-1} data-announce={o.announce} data-keep={o.keepScroll}>
          {children}
        </main>
        <footer class="foot">
          <p>Words only. No images, adverts or comment threads.</p>
          <nav aria-label="Site">
            <a href="/charter">Charter</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href={REPOSITORY} rel="noopener">Source code</a>
          </nav>
        </footer>
        <div id="live" class="sr" aria-live="polite" role="status"></div>
        <dialog id="drawer" class="drawer" aria-label="Linked entry">
          <form method="dialog"><button class="button" aria-keyshortcuts="Escape">Close</button></form>
          <div data-drawer-body></div>
        </dialog>
        <dialog id="help" class="sheet" aria-labelledby="help-title">
          <h2 id="help-title">Keyboard shortcuts</h2>
          <dl class="keys">
            <dt><kbd>1</kbd> to <kbd>4</kbd></dt><dd>Take a choice</dd>
            <dt><kbd>→</kbd></dt><dd>Continue</dd>
            <dt><kbd>R</kbd></dt><dd>Rewind one step</dd>
            <dt><kbd>/</kbd></dt><dd>Search</dd>
            <dt><kbd>Esc</kbd></dt><dd>Close a drawer</dd>
          </dl>
          <form method="dialog"><button class="button">Close</button></form>
        </dialog>
      </body>
    </html>
  );
  return c.html(`<!doctype html>${withTokens(String(await tree), token)}`, o.status ?? 200);
}

const PrefGroup = (p: { legend: string; name: string; value: string; options: [string, string][] }) => (
  <fieldset>
    <legend>{p.legend}</legend>
    <div class="segments">
      {p.options.map(([value, label]) => (
        <label>
          <input type="radio" name={p.name} value={value} checked={value === p.value} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  </fieldset>
);
