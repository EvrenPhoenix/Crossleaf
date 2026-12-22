import type { Child } from 'hono/jsx';
import type { Ctx } from '../context';
import { csrfToken, withTokens } from '../csrf';
import { REPOSITORY, TAGLINE } from '../config';
import { assets } from '../generated/assets';
import { emblemPath } from '../lib/emblem';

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
  script?: 'auth' | 'composer';
  status?: 200 | 400 | 403 | 404 | 409 | 422 | 429 | 500;
}

const [LEAF, STEM] = [emblemPath('a'), emblemPath('#')];
const Emblem = () => (
  <svg class="emblem" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
    <path class="leaf" d={LEAF} />
    <path class="stem" d={STEM} />
  </svg>
);

export async function page(c: Ctx, o: PageOptions, children: Child) {
  const { name, origin } = c.get('site');
  const prefs = c.get('prefs');
  const user = c.get('user');
  const path = new URL(c.req.url).pathname;
  const title = o.title ? `${o.title}, ${name}` : `${name}: ${TAGLINE.replace(/\.$/, '')}`;
  const description = o.description ?? `${TAGLINE} No account needed to read or choose.`;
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
          <meta name="theme-color" content="#f8f6f1" media={prefs.theme === 'auto' ? '(prefers-color-scheme: light)' : undefined} />
        )}
        {prefs.theme !== 'paper' && (
          <meta name="theme-color" content="#111110" media={prefs.theme === 'auto' ? '(prefers-color-scheme: dark)' : undefined} />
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
        {[assets.display, assets.serif].map((href) => <link rel="preload" href={href} as="font" type="font/woff2" crossorigin="anonymous" />)}
        <meta name="csrf-token" content={token} />
        <link rel="stylesheet" href={assets.css} nonce={nonce} />
        <script type="module" src={assets.app} nonce={nonce}></script>
        {o.script && <script type="module" src={assets[o.script]} nonce={nonce}></script>}
      </head>
      <body>
        <a class="skip" href="#main">Skip to the text</a>
        <header class="bar">
          <div class="shell">
            <a class="brand" href="/" data-site><Emblem />{name}</a>
            <nav aria-label="Main" class="links">
              <a href="/#today">Today</a>
              <a href="/explore" aria-current={current('explore')}>Explore</a>
              <a href="/studio" aria-current={current('studio')}>Create</a>
              {!user && <a href="/sign-in" aria-current={current('account')}>Sign in</a>}
            </nav>
            <details class="menu" data-menu>
              <summary>
                <span class="when-wide">{user ? 'Account' : 'Display'}</span>
                <span class="when-narrow shut">Menu</span>
                <span class="open-only">Close</span>
              </summary>
              <div class="menu-body">
                <nav class="only-narrow" aria-label="Main, small screens">
                  <a href="/#today" data-shut>Today</a>
                  <a href="/explore" aria-current={current('explore')}>Explore</a>
                  <a href="/studio" aria-current={current('studio')}>Create</a>
                  {!user && <a href="/sign-in">Sign in</a>}
                </nav>
                <nav aria-label="Yours">
                  <a href="/library" aria-current={current('library')}>Library</a>
                  {user && <a href="/account" aria-current={current('account')}>Your account <span class="meta">@{user.handle}</span></a>}
                  {user?.role === 'admin' && <a href="/moderation">Moderation desk</a>}
                  <button type="button" class="quiet" data-help data-js>Keyboard shortcuts</button>
                </nav>
                <form method="post" action="/prefs" data-prefs>
                  <input type="hidden" name="return" value={path} />
                  <PrefGroup legend="Theme" name="theme" value={prefs.theme} options={[['auto', 'System'], ['paper', 'Paper'], ['ink', 'Ink']]} />
                  <PrefGroup legend="Reading typeface" name="face" value={prefs.face} options={[['serif', 'Serif'], ['sans', 'Sans']]} />
                  <PrefGroup legend="Text size" name="size" value={prefs.size} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Largest']]} />
                  <button class="btn" data-nojs>Apply</button>
                </form>
                {user && <form method="post" action="/sign-out"><button class="quiet">Sign out</button></form>}
              </div>
            </details>
          </div>
        </header>
        <main id="main" tabindex={-1} data-announce={o.announce} data-keep={o.keepScroll}>
          {children}
        </main>
        <footer class="foot">
          <div class="shell">
            <p>No adverts, no comment threads and no endless feed.</p>
            <nav aria-label="Site">
              <a href="/charter">Charter</a>
              <a href="/privacy">Privacy</a>
              <a href="/terms">Terms</a>
              <a href={REPOSITORY} rel="noopener">Source code</a>
            </nav>
          </div>
        </footer>
        <div id="live" class="sr" aria-live="polite" role="status"></div>
        <dialog id="drawer" class="drawer" aria-label="Linked entry">
          <form method="dialog"><button class="btn" aria-keyshortcuts="Escape">Close</button></form>
          <div data-drawer-body></div>
        </dialog>
        <dialog id="help" class="sheet" aria-labelledby="help-title">
          <h2 id="help-title">Keyboard shortcuts</h2>
          <dl>
            <dt><kbd>1</kbd> to <kbd>4</kbd></dt><dd>Take a choice</dd>
            <dt><kbd>→</kbd></dt><dd>Continue</dd>
            <dt><kbd>R</kbd></dt><dd>Rewind one step</dd>
            <dt><kbd>/</kbd></dt><dd>Search</dd>
            <dt><kbd>Esc</kbd></dt><dd>Close a drawer</dd>
          </dl>
          <form method="dialog"><button class="btn">Close</button></form>
        </dialog>
      </body>
    </html>
  );
  return c.html(`<!doctype html>${withTokens(String(await tree), token)}`, o.status ?? 200);
}

const PrefGroup = (p: { legend: string; name: string; value: string; options: [string, string][] }) => (
  <fieldset>
    <legend>{p.legend}</legend>
    <div class="choices-row">
      {p.options.map(([value, label]) => (
        <label>
          <input type="radio" name={p.name} value={value} checked={value === p.value} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  </fieldset>
);
