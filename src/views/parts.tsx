import type { Child } from 'hono/jsx';
import type { Author } from '../db/core';
import type { Backlink, Card } from '../db/junctions';
import type { Split } from '../db/runs';
import { minutes, type PassageSummary } from '../db/passages';
import { type Change, formatValue, type State } from '../lib/engine';
import { renderMarkdown } from '../lib/markdown';
import type { Choice, Citation, Disclosure, EdgeType, Stamp, StateVar } from '../lib/schema';
import { excerpt, percentages, plural, stampText } from '../lib/text';

export const STAMP_INFO: Record<Stamp, { slug: string; meaning: string }> = {
  DOCUMENTED: { slug: 'documented', meaning: 'Rests on public records, archives or reporting, with sources cited.' },
  'LIVED REPORT': { slug: 'lived', meaning: 'First-person experience, with identifying details left out.' },
  SCENARIO: { slug: 'scenario', meaning: 'A thought experiment. Openly invented, never testimony.' },
};

/** The three stamps differ by line as well as by word: solid, dashed or dotted. */
export const StampMark = ({ stamp, isSeed = false }: { stamp: Stamp; isSeed?: boolean }) => (
  <span class={`stamp ${STAMP_INFO[stamp].slug}`} title={STAMP_INFO[stamp].meaning}>{stampText({ stamp, isSeed })}</span>
);

/**
 * A pixel print, painted by client/art. Each scene is code, not a file, and is drawn again when the theme changes.
 * It is decoration beside words that say the same, so it is hidden from screen readers.
 */
export const Art = ({ scene, scale = 2 }: { scene: string; scale?: 2 | 3 | 4 }) => (
  <span class={`art x${scale}`} aria-hidden="true"><canvas data-art={scene} width={72} height={48}></canvas></span>
);

/** Seed Passages have a scene of their own. Others take one of the neutral ones, always the same for each. */
const SCENES: Record<string, string> = {
  'the-listening-stick': 'street',
  'broad-street-september-1854': 'pump',
  'the-last-sailing': 'sea',
  'words-in-the-room': 'door',
  'the-sixty-day-clock': 'desk',
};
const NEUTRAL = ['crossroads', 'library', 'compass'];
export const sceneOf = (slug: string) => SCENES[slug] ?? NEUTRAL[[...slug].reduce((n, x) => n + x.charCodeAt(0), 0) % NEUTRAL.length]!;

export const Byline = ({ author }: { author: Author }) => <a href={`/u/${author.handle}`}>{author.name}</a>;

export const Prose = ({ md, citations = 0, prefix = '', class: cls = 'prose' }: { md: string; citations?: number; prefix?: string; class?: string }) => (
  <div class={cls} dangerouslySetInnerHTML={{ __html: renderMarkdown(md, citations, prefix) }} />
);

/** Anything a reader may want but does not need at once: a heading, a short note and the rest folded away. */
export const Panel = (p: { title: string; note?: Child; open?: boolean; id?: string; children: Child }) => (
  <details class="panel" open={p.open} id={p.id}>
    <summary><h2>{p.title}</h2>{p.note !== undefined && <span class="note">{p.note}</span>}</summary>
    <div class="panel-body">{p.children}</div>
  </details>
);

/** Seed entries say plainly what they are; everything else carries its author's own disclosure. */
export const Provenance = (p: { stamp: Stamp; disclosure: Disclosure; isSeed: boolean }) => (
  <p class="provenance">
    <StampMark stamp={p.stamp} isSeed={p.isSeed} /> <span>{STAMP_INFO[p.stamp].meaning}</span>{' '}
    {p.isSeed ? (
      <span>
        <strong>Launch seed.</strong> Drafted with AI to show the form
        {p.stamp === 'LIVED REPORT' ? '; an illustrative composite, not a real person’s testimony.' : p.stamp === 'DOCUMENTED' ? ', from the sources listed.' : '.'}
      </span>
    ) : (
      <span>Disclosed as {p.disclosure}.</span>
    )}
  </p>
);

export const StateList = ({ vars, state, changes = [] }: { vars: StateVar[]; state: State; changes?: Change[] }) =>
  vars.length ? (
    <dl class="state" aria-label="Constraints">
      {vars.map((v) => {
        const change = changes.find((c) => c.label === v.label);
        return (
          <div class={[change && 'changed', v.kind !== 'number' && 'words'].filter(Boolean).join(' ') || undefined}>
            <dt>{v.label}</dt>
            <dd>
              {change && (
                <>
                  <s><span class="sr">was </span>{change.from}</s>
                  <span class="sr">, now </span>
                  <span aria-hidden="true"> → </span>
                </>
              )}
              {formatValue(v, state[v.key])}
            </dd>
          </div>
        );
      })}
    </dl>
  ) : null;

/** A count that never lets illustrative seed figures pass as readers. Every split quoted in a sentence uses one of these two. */
type Counted = { total: number; seed: number };
const illustrative = (s: Counted) => (s.seed === s.total ? 'all' : s.seed.toLocaleString('en-GB'));
export const outOf = (s: Counted) => `${s.total.toLocaleString('en-GB')}${s.seed ? ` (${illustrative(s)} illustrative)` : ''}`;
export const readersOf = (s: Counted) => `${s.total.toLocaleString('en-GB')} first-time readers${s.seed ? `, ${illustrative(s)} of them illustrative` : ''}`;

/** A leading share, such as '37% of 219 (180 illustrative)'. */
export const shareOf = (s: Counted & { topShare: number }) => `${Math.round(s.topShare * 100)}% of ${outOf(s)}`;

/** Sample size, with any illustrative seed figures counted out in full. */
export const SampleSize = ({ split }: { split: Split }) => (
  <p class="n">
    n = {split.total.toLocaleString('en-GB')} first {split.total === 1 ? 'visit' : 'visits'}
    {split.seed > 0 && `, of which ${split.seed.toLocaleString('en-GB')} illustrative seed`}
  </p>
);

export function shares(choices: Pick<Choice, 'id'>[], split: Split): number[] {
  return percentages(choices.map((c) => split.byChoice.get(c.id) ?? 0));
}

/** Choices after the reader has committed: the same list, now carrying the splits. */
export const Splits = (p: { choices: Choice[]; chosen?: string; first?: string; split: Split; showRecord?: boolean }) => {
  const pct = shares(p.choices, p.split);
  return (
    <div class="splits">
      <ol class="choices">
        {p.choices.map((c, i) => {
          const mine = c.id === p.chosen;
          return (
            <li class={mine ? 'mine' : undefined}>
              <div class="choice">
                <span class="key" aria-hidden="true">{i + 1}</span>
                <span class="label">
                  {c.label}
                  {mine && <span class="tag">Your choice</span>}
                  {!mine && c.id === p.first && <span class="tag">Your first choice</span>}
                  {p.showRecord && c.onRecord && <span class="tag">On record</span>}
                </span>
                <span class="pct">{pct[i]}%</span>
              </div>
              <span class={`bar-line w-${pct[i]}`} aria-hidden="true"></span>
            </li>
          );
        })}
      </ol>
      <SampleSize split={p.split} />
    </div>
  );
};

export const Sources = ({ citations, only, prefix = '', open }: { citations: Citation[]; only?: number[]; prefix?: string; open?: boolean }) => {
  const list = citations.map((c, i) => ({ c, n: i + 1 })).filter(({ n }) => !only || only.includes(n));
  if (!list.length) return null;
  return (
    <Panel title="Sources" note={list.length} open={open}>
      <ol class="sources">
        {list.map(({ c, n }) => (
          <li id={`${prefix}cite-${n}`} value={n}>
            {c.url.startsWith('https://') ? <a href={c.url} rel="noopener nofollow">{c.title}</a> : c.title}
            {[c.publisher, c.date].filter(Boolean).map((x) => `, ${x}`).join('')}
          </li>
        ))}
      </ol>
    </Panel>
  );
};

export const EDGE_LABEL: Record<EdgeType, { out: string; in: string }> = {
  LEADS_TO: { out: 'Leads to', in: 'Led here from' },
  FORKS_INTO: { out: 'Forks into', in: 'Forked from' },
  CONTRADICTS: { out: 'Contradicts', in: 'Contradicted by' },
  REFERENCES: { out: 'Refers to', in: 'Referred to by' },
};

export const placeOf = (c: Card) => (c.passage ? `in ${c.passage.title}` : c.domain || 'Fork');

const LinkCard = ({ link, drawer }: { link: Backlink; drawer?: boolean }) => (
  <li>
    <h3><a href={`/j/${link.card.id}`} data-drawer={drawer}>{link.card.title}</a></h3>
    <p>{excerpt(link.card.body, 130)}</p>
    <p class="meta cues">
      <StampMark {...link.card} />
      <span>{EDGE_LABEL[link.type][link.direction]}, {link.card.kind === 'fork' ? link.card.domain || link.card.author.name : placeOf(link.card)}</span>
    </p>
  </li>
);

/** Forks first, then the wider web of references in both directions. */
export const Connections = (p: { id: string; links: Backlink[]; choiceNumber?: number; drawer?: boolean; leads?: boolean; open?: boolean }) => {
  const forks = p.links.filter((l) => l.card.kind === 'fork');
  const rest = p.links.filter((l) => l.card.kind !== 'fork' && (p.leads || l.type !== 'LEADS_TO'));
  return (
    <>
      <Panel title="Other Real Paths" note={forks.length ? plural(forks.length, 'Fork') : 'No Forks yet'} open={p.open}>
        {forks.length ? (
          <ul class="lines">{forks.map((l) => <LinkCard link={l} drawer={p.drawer} />)}</ul>
        ) : (
          <p>If your own case turned out another way, that is worth more here than a comment.</p>
        )}
        <a class="btn" href={`/studio/fork?from=${p.id}${p.choiceNumber ? `&choice=${p.choiceNumber}` : ''}`}>Offer a different path</a>
      </Panel>
      {rest.length > 0 && (
        <Panel title="Connected entries" note={rest.length}>
          <ul class="lines">{rest.map((l) => <LinkCard link={l} drawer={p.drawer} />)}</ul>
        </Panel>
      )}
    </>
  );
};

export const PassageRow = ({ p, scale }: { p: PassageSummary; scale?: 2 | 3 }) => (
  <li class="entry">
    <Art scene={sceneOf(p.slug)} scale={scale} />
    <div>
      <h3><a href={`/p/${p.slug}`}>{p.title}</a></h3>
      <p>{p.standfirst}</p>
      <p class="meta cues">
        <StampMark {...p} />
        <span>{minutes(p)} minutes</span>
      </p>
    </div>
  </li>
);

export const CopyText = ({ text }: { text: string }) => (
  <Panel title="Share this">
    <textarea readonly rows={4} aria-label="Plain text to share">{text}</textarea>
    <button type="button" class="btn" data-copy data-js>Copy text</button>
  </Panel>
);

export const Problems = ({ errors }: { errors: string[] }) =>
  errors.length ? (
    <div class="problems" role="alert">
      {errors.length === 1 ? <p>{errors[0]}</p> : <ul>{errors.map((e) => <li>{e}</li>)}</ul>}
    </div>
  ) : null;

export const Notice = ({ children }: { children: Child }) => <p class="notice" role="status">{children}</p>;

export const Field = (p: {
  label: string;
  name: string;
  value?: string;
  hint?: Child;
  type?: string;
  rows?: number;
  required?: boolean;
  autocomplete?: string;
  maxlength?: number;
  minlength?: number;
  pattern?: string;
  count?: boolean;
  placeholder?: string;
  /** For names and codes, which a phone should not correct or capitalise. */
  verbatim?: boolean;
}) => {
  const id = `f-${p.name}`;
  const shared = {
    id,
    name: p.name,
    required: p.required,
    maxlength: p.maxlength,
    minlength: p.minlength,
    placeholder: p.placeholder,
    'aria-describedby': p.hint ? `${id}-hint` : undefined,
    ...(p.verbatim && { spellcheck: false, autocapitalize: 'none' as const, autocorrect: 'off' }),
  };
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      {p.hint && <p class="hint" id={`${id}-hint`}>{p.hint}</p>}
      {p.rows ? (
        <textarea {...shared} rows={p.rows} data-count={p.count} data-grow>{p.value ?? ''}</textarea>
      ) : (
        <input {...shared} type={p.type ?? 'text'} value={p.value ?? ''} autocomplete={p.autocomplete} pattern={p.pattern} />
      )}
    </div>
  );
};

export const Select = (p: { label: string; name: string; value?: string; options: [string, string][]; hint?: string }) => (
  <div class="field">
    <label for={`f-${p.name}`}>{p.label}</label>
    {p.hint && <p class="hint" id={`f-${p.name}-hint`}>{p.hint}</p>}
    <select id={`f-${p.name}`} name={p.name} aria-describedby={p.hint ? `f-${p.name}-hint` : undefined}>
      {p.options.map(([value, label]) => <option value={value} selected={value === p.value}>{label}</option>)}
    </select>
  </div>
);
