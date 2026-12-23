# Crossleaf

### [Read it live at crossleaf.assistant-service.workers.dev](https://crossleaf.assistant-service.workers.dev)

Crossleaf publishes short stories that stop at a hard decision. You choose, then see what happened and what other readers did. You can also read how the same moment went for someone else. There are no feeds, scores, comments or adverts, and only publishing needs an account.

## Ownership & Public Access Notice

**Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved.**

This repository is public for viewing and as proof of authorship only. **It is not open source, and no licence is granted.** You may not copy, modify, host, deploy, redistribute or sell any part of it, or use it to train or evaluate AI models. Being able to view or fork it on GitHub does not change that. The full terms are in [LICENSE](./LICENSE).

Unsolicited pull requests are not accepted. For written permission, email [evrenphoenix@gmail.com](mailto:evrenphoenix@gmail.com).

## What is in it

- **Step**: a single moment, usually 40 to 250 words, with two to four defensible choices. The code calls it a junction.
- **Passage**: 2 to 12 steps, counting the ending. Choices change up to five declared constraints.
- **Fork**: another author's 'in my case it went differently', attached to the exact step where it parts.

It runs on one Cloudflare Worker, one D1 database and static assets. It needs no API key, email service or other third party.

## Run it locally

The instructions from here on are the owner's working notes. They do not give anyone else permission to run or deploy Crossleaf.

Node 22.18 or later.

```sh
npm ci
npm run setup     # applies the migrations and seed to a local D1
npm run dev       # http://localhost:8787
```

| Command | What it does |
| --- | --- |
| `npm test` | Builds, then runs the tests inside the Workers runtime against a real local D1 |
| `npm run smoke` | Walks through a running site end to end over HTTP, then removes its own account and choices. `npm run smoke -- https://…` points it elsewhere |
| `npm run lint` | Oxlint, with any warning treated as a failure |
| `npm run typecheck` | `wrangler types`, build, then TypeScript for the Worker and the browser code |
| `npm run check` | All of the above except the smoke test, plus `wrangler deploy --dry-run` |

To try secrets locally, copy `.dev.vars.example` to `.dev.vars`. It is ignored by Git.

## How it is built

TypeScript throughout. [Hono](https://hono.dev) renders HTML on the server; Preact is used only on the page for writing a Passage.

| Folder | Holds |
| --- | --- |
| `src/config.ts` | Limits, rates and subjects. The name and address are the `APP_NAME` and `APP_BASE_URL` vars, read in `src/context.ts` |
| `src/lib/` | Pure code shared by server and browser: state engine, validator, Markdown, schemas, exports |
| `src/db/` | Database queries, apart from the sign-in ones kept in `src/auth/` |
| `src/auth/`, `src/ai/` | Two swappable seams, described below |
| `src/routes/`, `src/views/` | Pages and their markup |
| `client/` | Reader script with the front page illustration (7 kB compressed), composer (18 kB) and passkeys (6 kB), the last two loaded only where used |
| `client/styles/` | The design system: `tokens`, `base`, `parts`, `screens` and `motion`, in that order of precedence |
| `client/art/` | The front page illustration, and the only pixel artwork on the site. `field.ts` is the dithering engine, `hero.ts` the scene |
| `seed/content/` | Launch Passages and Forks as typed data |

The decisions that shaped it:

- **The front page is one screen.** `/` never scrolls, on any device or at any text size. The words take the room they need, in sizes that follow the window's height as well as its width, and the picture fills what is left. Only at around 400% zoom, where the words cannot fit, does it scroll like any other page. One line under the buttons is about today's story. If the database cannot be reached, a plain line takes its place.
- **Every page is one step from it.** `/today` opens the day's story at the step the reader has reached, `/explore` lists the rest and `/create` is for writing. The brand always leads back to `/`. Old `/studio` addresses redirect.
- **Pages work before scripts do.** Reading, choosing, Rewind, search and Forks are ordinary links and forms. A small script makes them instant and adds shortcuts and the side drawer. Only the composer and accounts, which rely on passkeys, require JavaScript.
- **One primary action a screen.** Buttons come in three kinds: solid for the one main action, outlined for supporting ones and plain text for the rest. Reading keeps to a single 660px column, and whatever is wanted later, such as Forks, sources or AI notes, waits below a rule in a labelled row that opens in place.
- **Every colour, size and space is a token.** `client/styles/tokens.css` holds the Paper and Ink palettes, one champagne gold accent, the type scale and an 8px rhythm. Ink is written once, and the build repeats it for readers whose system is dark. Source Serif 4, with its optical sizes, sets headings and prose, and Schibsted Grotesk sets controls. Both are served from the site itself.
- **The one picture is a program.** The front page scene is painted cell by cell and drawn to a canvas, with every cell a whole number of the screen's own pixels. Shapes are flat and crisp, and an 8 by 8 Bayer screen blends only light and slopes. It is never shrunk: a tall phone shows more sky and a wide screen more coast. It uses eight colours in each theme, read from the tokens, so Paper gets a pale dawn and Ink a clear night. It moves gently, can be paused and stays still for anyone who asks for reduced motion. It appears nowhere else, and nothing else on the site is drawn in pixels.
- **Corners have three sizes.** Things to press are fully round, boxes to fill are soft (`--radius`) and frames are softer still (`--frame`).
- **Movement is calm and cheap.** `client/styles/motion.css` holds all of it. Entrances take 550 to 850 ms and settle slowly, controls answer in about 240 ms, and only `transform`, `opacity` and `clip-path` ever change. A test checks this. Readers who ask for reduced motion get none.
- **The words are plain.** Sentences are short, active and in everyday British English, without losing facts or weight. The same rule is in the AI instructions in `src/ai/feature.ts`.
- **A walk is a list of choices.** State is replayed from that list each time, so Rewind is just a shorter list. Effects and conditions are data picked from fixed operations; nothing an author writes is ever evaluated.
- **Writing reads like the story.** `client/composer.tsx` is one page, top to bottom: what happens, what a person could do, what comes of it and how it ends. Steps join themselves up (`src/lib/draft.ts`), so a branch is something an author can ask for and never has to arrange. The summary, the type of story and its sources are asked for only at 'Publish', and everything else waits under 'Options' or 'More tools'. A visitor can start without an account: the story stays in their browser and moves to their account when they sign in. Every rule a draft can break is written in `src/lib/validator.ts` as a sentence an author can act on, and choosing it goes to the box concerned.
- **A first pick is a database key.** `first_picks` is keyed on reader and step, and triggers keep `choice_stats` in step. Rewinds, replays and double-clicks cannot count twice, whatever the application code does.
- **Signing in merges, never adds.** Where an anonymous reader and an account have both chosen, the earlier pick stays and the later one leaves the splits.
- **Every figure is a real reader.** Splits count first visits only and always give `n`. Below 20 readers (`ENOUGH` in `src/lib/instinct.ts`) they show plain counts, and percentages, remarks and the Majority or Contrarian line wait. The old `seed_n` column is no longer read and holds zeros.
- **An edition is a row.** The first request of the day, London time, stores that day's story in `editions`: whichever has waited longest, new ones first. Publishing or hiding other stories cannot change it afterwards. Edition #001 was 22 December 2026.
- **The Instinct Profile is a sum anyone can check.** Each choice may carry `leans` (cautious or bold, rules or improvise), and a reader's own reason counts over them. A line needs three choices before it shows a result. It is kept with the reader's choices, before and after signing in, and only they can see it. There are no points and no rankings.
- **A reason is given once.** The tags are a fixed list checked on the server and stored on the first pick, so they merge, export and delete with it. Other readers see only the most common one from the other side.
- **Edges are rows.** `LEADS_TO`, `FORKS_INTO`, `CONTRADICTS` and `REFERENCES` share one table indexed on both ends, which is what makes backlinks cheap.
- **Reading sets no cookie.** One appears with the first committed choice. There is no analytics script. The Moderation page shows a week's totals of readers, stories started and new accounts, counted from the database.

### Sign-in

The flow is Rank Zero's, rebuilt for browsers. It needs no password, email address or third party.

- **Username.** 3 to 20 English letters and digits, checked as you type. Capitals are kept, but `Ledger` and `LEDGER` are the same name. It is held only once the passkey exists.
- **Passkeys.** Signing in asks for no username. The device must verify the person. Each challenge works once and lasts five minutes. An account can hold ten passkeys, and the last cannot be removed.
- **Recovery key.** 32 characters, shown once, with a check that it was saved. Only a salted PBKDF2 verifier is stored. Using it replaces every passkey, ends every session and issues a new key. Five wrong keys lock recovery for 15 minutes.
- **Fresh checks.** Changing the username, passkeys or recovery key, or deleting the account, needs the passkey again. Each check allows one action.
- **Sessions.** 30 days from the last visit and 90 days at most, listed with browser and country, and ended at once from the account page.

Where Crossleaf differs, and why:

| Rank Zero | Crossleaf |
| --- | --- |
| Access and refresh tokens, held by the app | One `HttpOnly; SameSite=Lax` cookie, which page scripts cannot read. Its token is still replaced every 15 minutes or so, and a used one coming back ends the session |
| Deleted accounts are erased within 30 days | Erased at once, as the Privacy page promises |
| Needs a signing secret | Needs none. `RECOVERY_PEPPER` is optional |
| Recovery key can be saved as a QR code | Copy, or save as a text file |
| Android origins and `assetlinks.json` | Not needed |

`src/auth/provider.ts` is the seam: implement `AuthProvider` and return it from `src/auth/index.ts` to use something else. Cookies, CSRF checks and the merging of reading history stay as they are.

## Deploy to Cloudflare

```sh
npx wrangler login
npx wrangler d1 create crossleaf --location weur --update-config=false
```

Skip the second line if `npx wrangler d1 list` already shows `crossleaf`. No ID needs copying: Wrangler finds the database by its name, so none is committed here. Then:

```sh
npm run db:migrate:remote
npm run db:seed:remote      # optional, and safe to repeat
npm run deploy
```

Deploy from your own machine or a CI job. A sandbox whose proxy replaces the `Authorization` header will fail at the asset upload with a 401, because that step uses its own short-lived token.

Wrangler prints the `workers.dev` address. Check it with `npm run smoke -- https://<that address>`.

**Deploying from GitHub.** `.github/workflows/deploy.yml` checks every pull request, then applies migrations and deploys whenever `main` changes. It never runs the seed. To set it up:

1. In Cloudflare, open **Manage account → Account API tokens** and create a custom token called `github-actions-crossleaf`. Give it, on this account only: *Workers Scripts: Edit*, *D1: Edit* and *Account Settings: Read*. Set an expiry date and note when to renew it.
2. Store it, with the account ID, as repository secrets. Each command asks for the value, so neither ends up in your shell history:
   ```sh
   gh secret set CLOUDFLARE_API_TOKEN --repo EvrenPhoenix/crossleaf
   gh secret set CLOUDFLARE_ACCOUNT_ID --repo EvrenPhoenix/crossleaf
   ```

Cloudflare cannot limit such a token to one Worker, so it could change others on the same account. GitHub does not give secrets to pull requests from forks.

**First administrator.** Register on the site, then either:

```sh
openssl rand -hex 24                            # make a long random token
npx wrangler secret put ADMIN_BOOTSTRAP_TOKEN   # paste it when asked
```

and enter it at `/account/admin`. It works once, only while there is no administrator. Remove it with `npx wrangler secret delete ADMIN_BOOTSTRAP_TOKEN`. Or skip the secret:

```sh
npx wrangler d1 execute DB --remote --command "UPDATE users SET role = 'admin' WHERE handle = 'YourUsername'"
```

**Plan.** Hashing a recovery key took about 20 ms on the build machine, and the Workers Free plan allows 10 ms of CPU a request. Reading and signing in should fit; registering and recovering may not. Use Workers Paid for a public launch.

**Backups.** `wrangler d1 export` refuses databases with FTS5 tables, which this has. Use D1 Time Travel to restore, and the site's own JSON exports for portable copies.

## AI and live web search

With no key, the AI layer makes no network calls and shows no invented output. Its panels read 'AI tools inactive — add NVIDIA_API_KEY or AI_API_KEY to activate', and `/api/capabilities` reports `enabled: false`. One command changes that, with no code to edit, and asks for the value so that it stays out of your shell history:

```sh
npx wrangler secret put NVIDIA_API_KEY
npx wrangler secret put TAVILY_API_KEY   # optional: live web search
```

`secret put` deploys at once. NVIDIA is reached at `https://integrate.api.nvidia.com/v1/chat/completions`, with `nvidia/nemotron-3-ultra-550b-a55b` first and `nvidia/nemotron-3.5-super-vl-120b-a12b` tried once if that is busy, failing or slow.

**Why Tavily.** NVIDIA's endpoint has no web search of its own: it accepts `function` tools only and rejects anything else. So reading notes and ‘Check my sources’ offer the model a `web_search` function, the Worker runs up to three searches through Tavily, and the results go back numbered. Every answer lists the pages it drew on. A draft stamped LIVED REPORT is never searched for, contact details are stripped from queries, and without a key, or past the daily limit, the tools answer without the web.

To use another provider, leave `NVIDIA_API_KEY` unset and set `AI_API_KEY`. A key starting `sk-ant-` selects Anthropic; any other selects OpenAI. The rest is optional, and set the same way:

| Secret | Use |
| --- | --- |
| `AI_PROVIDER` | `anthropic`, `openai`, `workers-ai` or `openai-compatible` |
| `AI_BASE_URL` | Required for the last two. Workers AI: `https://api.cloudflare.com/client/v4/accounts/<account-id>/ai/v1` |
| `AI_MODEL` | Required for the last two. Otherwise replaces the default: NVIDIA's above, `claude-opus-5-6` or `gpt-6.2-sol` |
| `AI_DAILY_TOKEN_CAP` | Site-wide tokens a day, 500,000 if unset |

This turns on the writing tools (ask an editor, look for contradictions, look for private details, check my sources, find similar stories), Path Debrief, reading notes, translation, search by meaning and moderation triage. Each needs an account, has a daily limit and caches its answers. Use on a draft raises its AI disclosure, which the author cannot lower. No tool writes testimony, and none publishes or rejects anything.

Worth knowing:

- The default Anthropic model needs an organisation with 30-day data retention. If yours has zero retention, set `AI_MODEL` to one that allows it.
- Requests to Anthropic opt in to its server-side fallback, so a refused request may be answered by another of its models.
- Drafts, and the paths of readers who ask for a debrief, go to the provider. The Privacy page names it, and Tavily, by itself.
- Tests use mocked replies. `npm run smoke` asks a running site one real question when AI is on.
- Anthropic does not get the web search tool; the others do.

## Adding a custom domain later

**Do this before inviting people if you can.** A passkey works only at the hostname where it was made. After a move, each account has to go through 'Recover your account' with its recovery key, which makes a new passkey at the new address.

1. Add the domain to your Cloudflare account, then add a route to `wrangler.jsonc`:
   ```jsonc
   "routes": [{ "pattern": "example.org", "custom_domain": true }]
   ```
2. Set `"APP_BASE_URL": "https://example.org"` under `vars`, and `"workers_dev": false` if the old address should close.
3. `npm run deploy`.

Permalinks, canonical links, the sitemap, `robots.txt`, the feed, cookie flags and the permitted origin all follow `APP_BASE_URL`. While it is blank they follow the address of the request. The sign-in pages redirect there too. `APP_NAME` renames the site.

## The seed

Five Passages of six steps each, and ten Forks, across *Unseen Jobs & Trades* and *Historical & Civic Turning Points*. The seed is idempotent and never touches real reader counts.

**It was drafted with AI and needs a human editor before launch.** The site labels it as a launch seed on every entry. In particular:

- The Forks stamped `LIVED REPORT` show what the form looks like. They are not testimony, and appear on the site as 'Lived Report (illustrative)'. Replace them with real accounts, or remove them, before inviting readers.
- The two `DOCUMENTED` Passages (Broad Street 1854, and thalidomide at the FDA) were checked against the sources they cite. Have someone else check them too.

## Security in a public repository

- `.gitignore` covers `.dev.vars*`, `.env*`, `.wrangler/`, SQLite files and generated output. Only the blank `.dev.vars.example` is committed.
- Everything named `NVIDIA_*`, `TAVILY_*`, `AI_*`, `ADMIN_*` or `RECOVERY_*` is a secret. Never add one to `vars`. There are no default passwords.
- Turn on GitHub secret scanning and push protection. If a secret is ever committed, rotate it; deleting the commit is not enough.
- The content security policy admits only the script and stylesheet tags the Worker wrote for that one page, by a nonce. Nothing inline runs, and there is no third-party origin. Author text goes through a small Markdown renderer that escapes everything first.
- Every change must come from this site's own pages (`Origin`, `Referer` and `Sec-Fetch-Site`) and carry a CSRF token tied to the session. Forms and JSON are read against exact shapes, so an unexpected field is refused.
- Sessions end after 30 days unused and after 90 days in any case. The token is replaced as it ages and whenever a passkey, recovery key or role changes.
- Sign-in, search, AI and every change are rate limited by address, and by account where there is one. A refusal is a `429` with `Retry-After`.
- Private pages, and any reply that sets a cookie, are sent `no-store, private`. Errors say nothing about their cause, and logs are redacted.
- Network addresses are used only for rate limits. Any that are stored are salted hashes, and the salt changes daily.
- `RECOVERY_PEPPER` is optional: 32 or more random characters mixed into recovery key verifiers. If you want it, set it before launch. Changing or removing it stops every key issued while it was set.

## Before launch

**Legal.** This is a list to take to an adviser, not legal advice.

- [ ] Online Safety Act 2023: Crossleaf publishes what users write, so expect it to count as a user-to-user service. Complete and keep an illegal content risk assessment and a children's access assessment, and follow Ofcom's codes.
- [ ] Put your legal name and a contact address on the Terms and Privacy pages, and have both reviewed. The text there is a draft.
- [ ] Check whether you must pay the ICO data protection fee. Decide who answers data requests and defamation complaints.

**Moderation.** Nothing appears until a person approves it at `/moderation`.

- [ ] Name at least two moderators, and agree how quickly reports are answered. Reports of illegal content and identified people come first.
- [ ] For each submission, ask: is the stamp honest, could anyone be identified, do the sources support the text, is every choice defensible?
- [ ] Hide first and discuss afterwards if there may be real harm. Always give a reason; the author sees it, and the log keeps it.
- [ ] Keep what is needed before removing illegal material, and know whom to contact.
- [ ] Mark reliable authors as trusted to raise their weekly limit. Suspension ends their sessions at once.

**Email, optional.** Readers can already opt in to a weekly digest and preview it, but nothing is sent.

- [ ] Implement `Mailer` in `src/lib/mail.ts` for your provider, keeping its key as a secret.
- [ ] Add a Cron Trigger and a `scheduled` handler that sends `renderDigest` to users with `digest = 1`.
- [ ] Confirm addresses before sending. They are not verified today.

**Site.**

- [ ] Edit the seed as described above.
- [ ] Run `npm run check`, then the smoke test against the deployed address.
