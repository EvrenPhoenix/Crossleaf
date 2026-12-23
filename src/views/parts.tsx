import type { Child } from 'hono/jsx';
import type { Author } from '../db/core';
import type { Backlink, Card } from '../db/junctions';
import type { Split } from '../db/runs';
import { minutes, type PassageSummary } from '../db/passages';
import { type Change, formatValue, type State } from '../lib/engine';
import { ENOUGH } from '../lib/instinct';
import { renderMarkdown } from '../lib/markdown';
import type { Choice, Citation, Disclosure, EdgeType, Stamp, StateVar } from '../lib/schema';
import { excerpt, numbered, percentages, plural, stampText } from '../lib/text';

export const STAMP_INFO: Record<Stamp, { slug: string; meaning: string }> = {
  DOCUMENTED: { slug: 'documented', meaning: 'This really happened. It is based on public records or news reports, and the sources are listed.' },
  'LIVED REPORT': { slug: 'lived', meaning: 'Someone’s own experience, with names and private details left out.' },
  SCENARIO: { slug: 'scenario', meaning: 'An invented situation. It is not presented as something that happened.' },
};

/** The three types of story differ by line as well as by word: solid, dashed or dotted. */
export const StampMark = ({ stamp, isSeed = false }: { stamp: Stamp; isSeed?: boolean }) => (
  <span class={`stamp ${STAMP_INFO[stamp].slug}`} title={STAMP_INFO[stamp].meaning}>{stampText({ stamp, isSeed })}</span>
);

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
    <span>{STAMP_INFO[p.stamp].meaning}</span>{' '}
    {p.isSeed ? (
      <span>
        <strong>Example story.</strong> We wrote this with AI to show how the site works.
        {p.stamp === 'LIVED REPORT' ? ' It is illustrative: it combines common experiences and is not one real person’s account.' : p.stamp === 'DOCUMENTED' ? ' It uses the sources listed here.' : ''}
      </span>
    ) : (
      <span>The author says this is {p.disclosure}.</span>
    )}
  </p>
);

export const StateList = ({ vars, state, changes = [] }: { vars: StateVar[]; state: State; changes?: Change[] }) =>
  vars.length ? (
    <dl class="state" aria-label="What you are watching">
      {vars.map((v) => {
        const change = changes.find((c) => c.label === v.label);
        return (
          <div class={change ? 'changed' : undefined}>
            <dt>{v.label}</dt>
            <dd>
              {change && (
                <>
                  <s><span class="sr">was </span>{change.from}</s>
                  <span class="sr">, now </span>
                  <span aria-hidden="true"> → </span>
                </>
              )}
              <span class="now">{formatValue(v, state[v.key])}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  ) : null;

/** Where one choice stands among real readers' first choices. */
export interface Standing {
  same: number;
  most: number;
  total: number;
  share: number;
}
export function standing(choices: Pick<Choice, 'id'>[], id: string, split: Split): Standing {
  const at = choices.findIndex((c) => c.id === id);
  return { same: split.byChoice.get(id) ?? 0, most: Math.max(0, ...split.byChoice.values()), total: split.total, share: shares(choices, split)[at] ?? 0 };
}
/** A split in words: '37% of 219 readers', or the plain count while there are too few for a percentage to be fair. */
export const readersWho = (s: Pick<Standing, 'same' | 'total' | 'share'>) =>
  `${s.total >= ENOUGH ? `${s.share}%` : s.same.toLocaleString('en-GB')} of ${plural(s.total, 'reader')}`;

/** Said only when there are enough readers for it to mean something. */
export function callout(s: Standing): string | null {
  if (s.total < ENOUGH) return null;
  if (s.share <= 25) return `You took the rare path — ${s.share}% chose this.`;
  return s.share > 50 ? `You moved with the majority — ${s.share}%.` : null;
}

const SampleSize = ({ split }: { split: Split }) => (
  <p class="n">
    n = {split.total.toLocaleString('en-GB')}, first visits only.
    {split.total < ENOUGH && ` We show percentages once ${ENOUGH} readers have chosen.`}
  </p>
);

export function shares(choices: Pick<Choice, 'id'>[], split: Split): number[] {
  return percentages(choices.map((c) => split.byChoice.get(c.id) ?? 0));
}

/** Choices after the reader has committed: the same list, now carrying the splits. */
export const Splits = (p: { choices: Choice[]; chosen?: string; first?: string; split: Split; showRecord?: boolean }) => {
  const pct = shares(p.choices, p.split);
  const enough = p.split.total >= ENOUGH;
  return (
    <div class="splits">
      <ol class="choices">
        {p.choices.map((c, i) => {
          const mine = c.id === p.chosen;
          return (
            <li class={mine ? 'mine' : undefined}>
              <div class="choice">
                <span class="key" aria-hidden="true">{numbered(i + 1)}</span>
                <span class="label">
                  {c.label}
                  {mine && <span class="tag">Your choice</span>}
                  {!mine && c.id === p.first && <span class="tag">Your first choice</span>}
                  {p.showRecord && c.onRecord && <span class="tag">What really happened</span>}
                </span>
                <span class="pct">{enough ? `${pct[i]}%` : (p.split.byChoice.get(c.id) ?? 0)}</span>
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
  FORKS_INTO: { out: 'Different path', in: 'Branches off' },
  CONTRADICTS: { out: 'Disagrees with', in: 'Challenged by' },
  REFERENCES: { out: 'Mentions', in: 'Mentioned by' },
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
      <Panel title="Other paths" note={forks.length ? plural(forks.length, 'Fork') : 'None yet'} open={p.open}>
        {forks.length ? (
          <ul class="lines">{forks.map((l) => <LinkCard link={l} drawer={p.drawer} />)}</ul>
        ) : (
          <p>Did it go differently for you? Add your own version. It helps readers more than a comment would.</p>
        )}
        <a class="btn" href={`/create/fork?from=${p.id}${p.choiceNumber ? `&choice=${p.choiceNumber}` : ''}`}>Add a different path</a>
      </Panel>
      {rest.length > 0 && (
        <Panel title="Related stories" note={rest.length}>
          <ul class="lines">{rest.map((l) => <LinkCard link={l} drawer={p.drawer} />)}</ul>
        </Panel>
      )}
    </>
  );
};

export const PassageRow = ({ p }: { p: PassageSummary }) => (
  <li class="entry" data-reveal>
    <h3><a href={`/p/${p.slug}`}>{p.title}</a></h3>
    <p>{p.standfirst}</p>
    <p class="meta cues">
      <StampMark {...p} />
      <span>{minutes(p)} minutes</span>
    </p>
  </li>
);

export const CopyText = ({ text }: { text: string }) => (
  <Panel title="Share this">
    <textarea readonly rows={4} aria-label="Plain text to share">{text}</textarea>
    <button type="button" class="btn" data-copy data-js>Copy text</button>
  </Panel>
);

/** Time left until the next story. Without scripts it simply says when. */
export const Countdown = ({ until }: { until: number }) => (
  <p class="countdown" role="timer" data-until={until}>Next Crossroads <time data-clock datetime={new Date(until).toISOString()}>at midnight, UK time</time></p>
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
  optional?: boolean;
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
      <label for={id}>{p.label}{p.optional && <span class="optional"> (optional)</span>}</label>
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
