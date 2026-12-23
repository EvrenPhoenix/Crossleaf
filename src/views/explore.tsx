import type { AiCapability } from '../ai/service';
import { DORMANT_NOTE } from '../ai/service';
import { PILLARS, type Pillar } from '../config';
import type { Card } from '../db/junctions';
import type { PassageSummary } from '../db/passages';
import type { ShelfItem } from '../db/runs';
import type { Hit } from '../db/search';
import { escapeHtml } from '../lib/markdown';
import { type EdgeType, type Stamp } from '../lib/schema';
import { plural, stampText } from '../lib/text';
import { EDGE_LABEL, Panel, PassageRow, placeOf, StampMark } from './parts';

const mark = (snippet: string) =>
  escapeHtml(snippet.replace(/\*\*|\[\^\d+\]/g, '')).replaceAll('\u0001', '<mark>').replaceAll('\u0002', '</mark>');

const TABS: [Stamp | '', string][] = [['', 'All'], ['DOCUMENTED', 'Documented'], ['LIVED REPORT', 'Lived reports'], ['SCENARIO', 'Scenarios']];

export const ExploreView = (p: {
  q: string;
  stamp?: Stamp;
  pillar?: Pillar;
  hits: Hit[] | null;
  widened: string[];
  notice?: string;
  passages: PassageSummary[];
  forks: Card[];
  shelves: { even: ShelfItem[]; agreed: ShelfItem[]; record: ShelfItem[] };
  crossings: { type: EdgeType; from: Card; to: Card }[];
  ai: AiCapability;
  signedIn: boolean;
}) => {
  const tab = (stamp: string) => {
    const query = new URLSearchParams(Object.entries({ q: p.q, stamp, pillar: p.pillar ?? '' }).filter(([, v]) => v)).toString();
    return `/explore${query && `?${query}`}`;
  };
  const { even, agreed, record } = p.shelves;
  return (
    <div class="shell page">
      <div class="page-head"><h1>Explore</h1></div>
      <form method="get" action="/explore" role="search" class="finder">
        <label for="q" class="sr">Search every story, step and Fork</label>
        <div class="search-line">
          <input id="q" type="search" name="q" value={p.q} placeholder="Try a job, a place or a problem" maxlength={200} autocomplete="off" />
          <button class="btn primary">Search</button>
        </div>
        {p.stamp && <input type="hidden" name="stamp" value={p.stamp} />}
        <details class="fold" open={!!p.pillar || p.widened.length > 0}>
          <summary>More ways to search</summary>
          <div class="narrow-by">
            <label>Subject
              <select name="pillar">
                <option value="">Any subject</option>
                {Object.entries(PILLARS).map(([id, name]) => <option value={id} selected={id === p.pillar}>{name}</option>)}
              </select>
            </label>
            <div>
              <label class="check">
                <input type="checkbox" name="meaning" value="1" disabled={!p.ai.enabled || !p.signedIn} checked={p.widened.length > 0} />
                <span>Search by meaning, with AI</span>
              </label>
              {!p.ai.enabled ? <p class="hint">{DORMANT_NOTE}</p> : !p.signedIn && <p class="hint"><a href="/sign-in?next=/explore">Sign in</a> to search by meaning.</p>}
            </div>
          </div>
        </details>
        <nav class="tabs" aria-label="Kind of account">
          {TABS.map(([stamp, label]) => <a href={tab(stamp)} aria-current={stamp === (p.stamp ?? '') ? 'page' : undefined}>{label}</a>)}
        </nav>
      </form>
      {p.notice && <p class="notice">{p.notice}</p>}

      {p.hits ? (
        <section>
          <h2>{p.hits.length ? plural(p.hits.length, 'result') : `Nothing found for ‘${p.q}’`}</h2>
          {p.widened.length > 0 && <p class="hint">Also looked for: {p.widened.join(', ')}.</p>}
          {!p.hits.length && (
            <div class="empty">
              <p>Try one word, or another tab. You can also <a href="/explore">see all stories</a>.</p>
            </div>
          )}
          <ul class="hits">
            {p.hits.map((h) => (
              <li class="hit" data-reveal>
                <h3><a href={h.href}>{h.title}</a></h3>
                <p dangerouslySetInnerHTML={{ __html: mark(h.snippet) }} />
                <p class="meta cues">
                  <StampMark stamp={h.stamp} isSeed={h.isSeed} />
                  <span>{[{ passage: 'Passage', junction: 'Step', fork: 'Fork' }[h.kind], h.context].filter(Boolean).join(', ')}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <section>
            <h2 class="sr">Passages</h2>
            {p.passages.length ? (
              <ul class="entries two">{p.passages.map((s) => <PassageRow p={s} />)}</ul>
            ) : (
              <div class="empty"><p>There are no stories of this type yet. <a href="/create">Write the first one</a>, or <a href="/explore">see all stories</a>.</p></div>
            )}
          </section>
          <div class="panels">
            {p.forks.length > 0 && (
              <Panel title="Forks" note={p.forks.length}>
                <ul class="lines">
                  {p.forks.map((f) => <li><a href={`/j/${f.id}`}>{f.title}</a><span class="meta">{stampText(f)}, {placeOf(f)}</span></li>)}
                </ul>
              </Panel>
            )}
            <Shelf title="Hardest to agree on" blurb="Readers were split. No choice got half of the votes." items={even} line={(s) => `‘${s.topLabel}’ led with ${shareOf(s)}`} />
            <Shelf title="Easiest to agree on" blurb="Most readers made the same choice." items={agreed} line={(s) => `${shareOf(s)} chose ‘${s.topLabel}’`} />
            <Shelf title="Different from history" blurb="Most readers did not choose what really happened." items={record} line={(s) => `${shareOf(s)} chose ‘${s.topLabel}’. What really happened: ‘${s.recordLabel}’`} />
            {p.crossings.length > 0 && (
              <Panel title="Same decision, different world" note={p.crossings.length}>
                <p class="hint">These stories come from very different jobs and places, but the decision is the same.</p>
                <ul class="lines">
                  {p.crossings.map((x) => (
                    <li>
                      <a href={`/j/${x.from.id}`}>{x.from.title}</a>
                      <span class="meta">{x.from.domain && `${x.from.domain}. `}{EDGE_LABEL[x.type].out} <a href={`/j/${x.to.id}`}>{x.to.title}</a>{x.to.domain && `, ${x.to.domain}`}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        </>
      )}
    </div>
  );
};
/** A leading share, such as '37% of 219 readers'. A shelf only holds steps that enough people have reached. */
const shareOf = (s: ShelfItem) => `${Math.round(s.topShare * 100)}% of ${plural(s.total, 'reader')}`;
const Shelf = (p: { title: string; blurb: string; items: ShelfItem[]; line: (s: ShelfItem) => string }) =>
  p.items.length ? (
    <Panel title={p.title} note={p.items.length}>
      <p class="hint">{p.blurb}</p>
      <ul class="lines">
        {p.items.map((s) => <li><a href={`/j/${s.id}`}>{s.title}</a><span class="meta">{p.line(s)}</span></li>)}
      </ul>
    </Panel>
  ) : null;

export const AuthorView = (p: { name: string; handle: string; bio: string; isSeed: boolean; passages: PassageSummary[]; forks: Card[] }) => (
  <article class="column page">
    <div class="page-head">
      <div>
        <h1>{p.name}</h1>
        <p class="meta">@{p.handle}</p>
        {p.bio && <p>{p.bio}</p>}
      </div>
    </div>
    {p.isSeed && <p class="notice">This is an illustrative author, not a real person. We created this name for our example stories.</p>}
    {p.passages.length > 0 && <section><h2>Passages</h2><ul class="entries">{p.passages.map((s) => <PassageRow p={s} />)}</ul></section>}
    {p.forks.length > 0 && (
      <section>
        <h2>Forks</h2>
        <ul class="lines">{p.forks.map((f) => <li><a href={`/j/${f.id}`}>{f.title}</a><span class="meta">{[stampText(f), f.domain].filter(Boolean).join(', ')}</span></li>)}</ul>
      </section>
    )}
    {!p.passages.length && !p.forks.length && <p>This writer has not published anything yet.</p>}
  </article>
);
