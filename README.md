# Crossleaf

A calm, text-only crossroads. Readers walk real decisions one moment at a time, see how other people chose, and branch into other authors' accounts of the same turn. There are no images, feeds, scores, comments or adverts, and nothing needs an account except writing.

- **Junction**: a single moment, 120 to 250 words, with two to four defensible choices.
- **Passage**: 4 to 12 Junctions, five to ten minutes. Choices change up to five declared constraints.
- **Fork**: another author's 'in my case it went differently', attached to the exact Junction where it parts.

It runs on one Cloudflare Worker, one D1 database and static assets. It needs no API key, email service or other third party.

## Run it locally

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
| `npm run typecheck` | `wrangler types`, build, then TypeScript for the Worker and the browser code |
| `npm run check` | All of the above except the smoke test, plus `wrangler deploy --dry-run` |

To try secrets locally, copy `.dev.vars.example` to `.dev.vars`. It is ignored by Git.

## How it is built

TypeScript throughout. [Hono](https://hono.dev) renders HTML on the server; Preact is used only in the Passage composer.

| Folder | Holds |
| --- | --- |
| `src/config.ts` | Limits, rates and subjects. The name and address are the `APP_NAME` and `APP_BASE_URL` vars, read in `src/context.ts` |
| `src/lib/` | Pure code shared by server and browser: state engine, validator, Markdown, schemas, exports |
| `src/db/` | The only place with SQL |
| `src/auth/`, `src/ai/` | Two swappable seams, described below |
| `src/routes/`, `src/views/` | Pages and their markup |
| `client/` | Reader script (about 5 kB), composer (about 39 kB, loaded only there), styles |
| `seed/content/` | Launch Passages and Forks as typed data |

The decisions that shaped it:

- **Pages work before scripts do.** Reading, choosing, Rewind, search and Forks are ordinary links and forms. A small script makes them instant and adds shortcuts and the side drawer. Only the composer requires JavaScript.
- **A walk is a list of choices.** State is replayed from that list each time, so Rewind is just a shorter list. Effects and conditions are data picked from fixed operations; nothing an author writes is ever evaluated.
- **A first pick is a database key.** `first_picks` is keyed on reader and Junction, and triggers keep `choice_stats` in step. Rewinds, replays and double-clicks cannot count twice, whatever the application code does.
- **Signing in merges, never adds.** Where an anonymous reader and an account have both chosen, the earlier pick stays and the later one leaves the splits.
- **Illustrative figures cannot pass as readers.** They sit in their own column (`seed_n`) and are counted out beside every split, including in text copied from the site.
- **Edges are rows.** `LEADS_TO`, `FORKS_INTO`, `CONTRADICTS` and `REFERENCES` share one table indexed on both ends, which is what makes backlinks cheap.
- **Reading sets no cookie.** One appears with the first committed choice. There is no analytics script. The moderation desk shows a week's totals of readers, walks and new accounts, counted from the database.

### Sign-in, and Rank Zero

The brief was to match the sign-in used by `rank-zero`. **That repository was not accessible while this was built, so nothing here is copied from it or assumes how it works.** Crossleaf has a self-contained provider instead: a handle, a password (PBKDF2-SHA-256, 100,000 rounds, the most Workers allows) and a one-time recovery code, so no email is needed. Session tokens are random, stored only as SHA-256 digests and sent in `HttpOnly; SameSite=Lax` cookies, with `Secure` and the `__Host-` prefix on HTTPS. Every request that changes something must come from the site's own origin.

To swap in Rank Zero later:

1. Write an adapter for the `AuthProvider` interface in `src/auth/provider.ts`. It answers one question: which user is this?
2. For a redirect-based sign-in, implement `begin` and `complete`. The routes `/auth/begin` and `/auth/callback` already call them. Verify `state` in `complete`.
3. Map the outside identity to a row in `users`, adding a small migration for the external ID.
4. Return the adapter from `getAuthProvider` in `src/auth/index.ts`.

Sessions, CSRF checks and the merging of reading history stay as they are.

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
npx wrangler d1 execute DB --remote --command "UPDATE users SET role = 'admin' WHERE handle = 'your-handle'"
```

**Plan.** A password hash took about 20 ms on the build machine, and the Workers Free plan allows 10 ms of CPU a request. Reading should fit; registering and signing in may not. Use Workers Paid for a public launch.

**Backups.** `wrangler d1 export` refuses databases with FTS5 tables, which this has. Use D1 Time Travel to restore, and the site's own JSON exports for portable copies.

## Turning AI on later

With no key, the AI layer makes no network calls and shows no invented output. Its panels read 'AI tools inactive — add AI_API_KEY to activate', and `/api/capabilities` reports `enabled: false`. One command changes that, with no code to edit:

```sh
npx wrangler secret put AI_API_KEY
```

A key starting `sk-ant-` selects Anthropic; any other selects OpenAI. `secret put` deploys at once. The rest is optional, and set the same way:

| Secret | Use |
| --- | --- |
| `AI_PROVIDER` | `anthropic`, `openai`, `workers-ai` or `openai-compatible` |
| `AI_BASE_URL` | Required for the last two. Workers AI: `https://api.cloudflare.com/client/v4/accounts/<account-id>/ai/v1` |
| `AI_MODEL` | Required for the last two. Otherwise replaces the default, `claude-opus-5-6` or `gpt-6.2-sol`. A smaller model will cost less |
| `AI_DAILY_TOKEN_CAP` | Site-wide tokens a day, 500,000 if unset |

This turns on the Editor & Stress-Tester, Logic & Consistency Reviewer, Privacy & Defamation Screener, Citation & Epistemic Checker, Cross-Linker, Path Debrief, reading notes, translation, search by meaning and moderation triage. Each needs an account, has a daily limit and caches its answers. Use on a draft raises its AI disclosure, which the author cannot lower. No tool writes testimony, and none publishes or rejects anything.

Before switching it on:

- The default Anthropic model needs an organisation with 30-day data retention. If yours has zero retention, set `AI_MODEL` to one that allows it.
- Requests to Anthropic opt in to its server-side fallback, so a refused request may be answered by another of its models.
- Drafts, and the paths of readers who ask for a debrief, will go to the provider. Update the Privacy page to name it.
- The adapters are tested against mocked responses only. Try each tool once with a real key.

## Adding a custom domain later

1. Add the domain to your Cloudflare account, then add a route to `wrangler.jsonc`:
   ```jsonc
   "routes": [{ "pattern": "example.org", "custom_domain": true }]
   ```
2. Set `"APP_BASE_URL": "https://example.org"` under `vars`, and `"workers_dev": false` if the old address should close.
3. `npm run deploy`.

Permalinks, canonical links, the sitemap, `robots.txt`, the feed, cookie flags and the permitted origin all follow `APP_BASE_URL`. While it is blank they follow the address of the request. People signed in at the old address will need to sign in again. `APP_NAME` renames the site.

## The seed

Five Passages of six Junctions each, and ten Forks, across *Unseen Jobs & Trades* and *Historical & Civic Turning Points*. The seed is idempotent and never touches real reader counts.

**It was drafted with AI and needs a human editor before launch.** The site labels it as a launch seed on every entry. In particular:

- The Forks stamped `LIVED REPORT` show what the form looks like. They are not testimony, and appear on the site as 'LIVED REPORT (illustrative)'. Replace them with real accounts, or remove them, before inviting readers.
- The two `DOCUMENTED` Passages (Broad Street 1854, and thalidomide at the FDA) were checked against the sources they cite. Have someone else check them too.
- The splits start with illustrative figures, labelled as such. To drop them:
  ```sh
  npx wrangler d1 execute DB --remote --command "UPDATE choice_stats SET seed_n = 0"
  ```
  Seeding again puts them back.

## Security in a public repository

- `.gitignore` covers `.dev.vars*`, `.env*`, `.wrangler/`, SQLite files and generated output. Only the blank `.dev.vars.example` is committed.
- Everything named `AI_*` or `ADMIN_*` is a secret. Never add one to `vars`. There are no default passwords.
- Turn on GitHub secret scanning and push protection. If a secret is ever committed, rotate it; deleting the commit is not enough.
- The content security policy allows no inline script or style and no third-party origin. Author text goes through a small Markdown renderer that escapes everything first.
- Network addresses are used only for rate limits, and are stored as salted hashes.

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
