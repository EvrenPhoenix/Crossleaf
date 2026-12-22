import type { AiCapability } from '../ai/service';
import { DORMANT_NOTE } from '../ai/service';
import { PILLARS, type Pillar } from '../config';
import type { Card } from '../db/junctions';
import type { PassageSummary } from '../db/passages';
import type { ShelfItem } from '../db/runs';
import type { Hit } from '../db/search';
import { escapeHtml } from '../lib/markdown';
import { type EdgeType, type Stamp, STAMPS } from '../lib/schema';
import { plural, stampText } from '../lib/text';
import { EDGE_LABEL, Panel, PassageRow, placeOf, shareOf, StampMark } from './parts';

const mark = (snippet: string) =>
  escapeHtml(snippet.replace(/\*\*|\[\^\d+\]/g, '')).replaceAll('\u0001', '<mark>').replaceAll('\u0002', '</mark>');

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
  const filtered = !!(p.stamp || p.pillar || p.widened.length);
  const { even, agreed, record } = p.shelves;
  return (
    <div class="column">
      <h1>Explore</h1>
      <form method="get" action="/explore" role="search" class="search">
        <label for="q" class="sr">Search Passages, Junctions and Forks</label>
        <div class="search-line">
          <input id="q" type="search" name="q" value={p.q} placeholder="A trade, a place, a kind of decision" maxlength={200} autocomplete="off" />
          <button class="button primary">Search</button>
        </div>
        <details class="filters" open={filtered}>
          <summary>Filter</summary>
          <div class="filter-body">
            <label>Stamp
              <select name="stamp">
                <option value="">Any stamp</option>
                {STAMPS.map((s) => <option selected={s === p.stamp}>{s}</option>)}
              </select>
            </label>
            <label>Subject
              <select name="pillar">
                <option value="">Any subject</option>
                {Object.entries(PILLARS).map(([id, name]) => <option value={id} selected={id === p.pillar}>{name}</option>)}
              </select>
            </label>
            <label class="check">
              <input type="checkbox" name="meaning" value="1" disabled={!p.ai.enabled || !p.signedIn} checked={p.widened.length > 0} />
              Search by meaning, with AI
            </label>
            {!p.ai.enabled ? <p class="hint">{DORMANT_NOTE}</p> : !p.signedIn && <p class="hint"><a href="/sign-in?next=/explore">Sign in</a> to search by meaning.</p>}
          </div>
        </details>
      </form>
      {p.notice && <p class="notice">{p.notice}</p>}

      {p.hits ? (
        <section>
          <h2>{p.hits.length ? plural(p.hits.length, 'result') : `Nothing found for ‘${p.q}’`}</h2>
          {p.widened.length > 0 && <p class="hint">Also looked for: {p.widened.join(', ')}.</p>}
          {!p.hits.length && <p>Try a single word, or clear the filters. You could also <a href="/explore">browse everything</a>.</p>}
          <ul class="entries">
            {p.hits.map((h) => (
              <li class="entry">
                <h3><a href={h.href}>{h.title}</a></h3>
                <p dangerouslySetInnerHTML={{ __html: mark(h.snippet) }} />
                <p class="meta">
                  <StampMark stamp={h.stamp} isSeed={h.isSeed} /> {{ passage: 'Passage', junction: 'Junction', fork: 'Fork' }[h.kind]} · {h.context}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <section>
            <h2>{p.stamp || p.pillar ? 'Matching Passages' : 'Passages'}</h2>
            {p.passages.length ? <ul class="entries">{p.passages.map((s) => <PassageRow p={s} />)}</ul> : <p>None yet under those filters.</p>}
          </section>
          <div class="panels">
            {p.forks.length > 0 && (
              <Panel title="Forks" note={p.forks.length}>
                <ul class="plain">
                  {p.forks.map((f) => <li><a href={`/j/${f.id}`}>{f.title}</a><span class="meta">{stampText(f)}, {placeOf(f)}</span></li>)}
                </ul>
              </Panel>
            )}
            <Shelf title="Closest calls" blurb="No choice here won half the room." items={even} line={(s) => `‘${s.topLabel}’ led with ${shareOf(s)}`} />
            <Shelf title="Near agreement" blurb="Most people went the same way." items={agreed} line={(s) => `${shareOf(s)} chose ‘${s.topLabel}’`} />
            <Shelf title="Against the record" blurb="Readers mostly chose what history did not." items={record} line={(s) => `${shareOf(s)} chose ‘${s.topLabel}’. On record: ‘${s.recordLabel}’`} />
            {p.crossings.length > 0 && (
              <Panel title="Across fields" note={p.crossings.length}>
                <p class="hint">Entries from different walks of life that turn on the same decision.</p>
                <ul class="plain">
                  {p.crossings.map((x) => (
                    <li>
                      <a href={`/j/${x.from.id}`}>{x.from.title}</a>
                      <span class="meta">{x.from.domain}. {EDGE_LABEL[x.type].out} <a href={`/j/${x.to.id}`}>{x.to.title}</a>, {x.to.domain}</span>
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
const Shelf = (p: { title: string; blurb: string; items: ShelfItem[]; line: (s: ShelfItem) => string }) =>
  p.items.length ? (
    <Panel title={p.title} note={p.items.length}>
      <p class="hint">{p.blurb}</p>
      <ul class="plain">
        {p.items.map((s) => <li><a href={`/j/${s.id}`}>{s.title}</a><span class="meta">{p.line(s)}</span></li>)}
      </ul>
    </Panel>
  ) : null;

export const AuthorView = (p: { name: string; handle: string; bio: string; isSeed: boolean; passages: PassageSummary[]; forks: Card[] }) => (
  <article class="column">
    <h1>{p.name}</h1>
    <p class="meta">@{p.handle}</p>
    {p.bio && <p>{p.bio}</p>}
    {p.isSeed && <p class="notice">An illustrative author supplied with the launch content, not a real person.</p>}
    {p.passages.length > 0 && <><h2>Passages</h2><ul class="entries">{p.passages.map((s) => <PassageRow p={s} />)}</ul></>}
    {p.forks.length > 0 && (
      <>
        <h2>Forks</h2>
        <ul class="plain">{p.forks.map((f) => <li><a href={`/j/${f.id}`}>{f.title}</a><span class="meta">{stampText(f)}, {f.domain}</span></li>)}</ul>
      </>
    )}
    {!p.passages.length && !p.forks.length && <p>Nothing published yet.</p>}
  </article>
);
