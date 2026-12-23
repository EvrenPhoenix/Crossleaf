import type { Child } from 'hono/jsx';
import type { AiCapability, Answer } from '../ai/service';
import { PILLARS } from '../config';
import type { Backlink, JunctionRecord } from '../db/junctions';
import { minutes, type PassageRecord, type PassageSummary } from '../db/passages';
import type { Ledger, OtherSide } from '../db/ledger';
import type { Run, Split } from '../db/runs';
import { describeCondition, diffState, isOpen, type Replay, type State, type Step, stepsAhead } from '../lib/engine';
import { instinct, REASONS } from '../lib/instinct';
import { citationMarks } from '../lib/markdown';
import type { Choice, JunctionDoc, Stamp, StateVar } from '../lib/schema';
import { forkParts, isAutoTitle } from '../lib/naming';
import { formatDate, numbered, plural, stampText } from '../lib/text';
import { AiTool } from './ai';
import { Byline, Connections, callout, Countdown, CopyText, EDGE_LABEL, Panel, PassageRow, placeOf, Prose, Provenance, readersWho, Sources, Splits, type Standing, standing, StampMark, StateList } from './parts';
import { Profile } from './ledger';

/** Choices before the reader has committed: real buttons in a real form, so they work without scripts. */
const ChoiceForm = (p: {
  action: string;
  choices: Choice[];
  vars?: StateVar[];
  state?: State;
  hidden: Record<string, string>;
}) => (
  <form method="post" action={p.action} data-swap>
    {Object.entries(p.hidden).map(([k, v]) => <input type="hidden" name={k} value={v} />)}
    <ol class="choices">
      {p.choices.map((c, i) => {
        const open = !p.state || isOpen(p.state, c);
        return (
          <li>
            <button class="choice" name="choice" value={c.id} disabled={!open} aria-keyshortcuts={String(i + 1)} data-key={i + 1}>
              <span class="key" aria-hidden="true">{numbered(i + 1)}</span>
              <span class="label">
                {c.label || <em>This choice has no words yet</em>}
                {!open && <span class="tag">{c.requires.map((r) => describeCondition(p.vars ?? [], r)).join('. ')}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  </form>
);

/** What this step is called on the page. It is only read aloud when it repeats the text below it, or when the story's own title has just been given. */
const StepHeading = ({ junction: j, focus, under, quiet }: { junction: Pick<JunctionDoc, 'title' | 'body'>; focus?: boolean; under?: boolean; quiet?: boolean }) => {
  const Tag = under ? 'h2' : 'h1';
  const hidden = quiet || isAutoTitle(j.title, j.body) ? 'sr' : undefined;
  return <Tag class={hidden} tabindex={focus ? -1 : undefined} data-focus={focus || undefined}>{j.title || 'Untitled step'}</Tag>;
};

/** Shown to the author while they play through their own draft. */
const PreviewBar = ({ passage: p }: { passage: PassageRecord }) =>
  p.status === 'published' ? null : (
    <p class="preview-bar">
      <span>Preview. Your choices here are not counted.</span>
      <a href={`/create/passage/${p.id}`}>Back to writing</a>
    </p>
  );

/**
 * The one line above a step: the story it belongs to and how far in the reader is. It opens to show the path. The total
 * is the longest way the story can still go from here, so it may fall when a choice leads to a shorter ending.
 */
const Trail = (p: { passage: PassageRecord; walk: Replay; step?: number; edition?: string }) => {
  const { slug, doc, isSeed } = p.passage;
  const here = p.walk.steps.length + 1;
  const total = p.walk.steps.length + stepsAhead(doc, p.walk.current?.id);
  const done = p.step ? Math.round((p.step / Math.max(total, 1)) * 100) : 100;
  return (
    <>
    <div class={`progress w-${done}${p.step === here ? ' advance' : ''}`} aria-hidden="true"></div>
    <nav class="strip" aria-label="Your path so far">
      <details>
        <summary>
          <span class="whence">{p.edition ? `Today’s Crossroads ${p.edition}` : doc.title || 'Untitled story'}</span>
          <span class="where">{p.step ? `Step ${p.step} of ${total}` : 'The end'}</span>
        </summary>
        <div class="so-far">
          <p class="meta cues"><StampMark stamp={doc.stamp} isSeed={isSeed} /><a href={`/p/${slug}`}>About this story</a></p>
          <ol class="steps">
            {p.walk.steps.map((s, i) => (
              <li aria-current={p.step === i + 1 ? 'step' : undefined}>
                <span class="key" aria-hidden="true">{numbered(i + 1)}</span>
                <a href={`/p/${slug}/${i + 1}`} data-swap>{s.junction.title || `Step ${i + 1}`}</a>
              </li>
            ))}
            {p.walk.current && (
              <li aria-current={p.step === here ? 'step' : undefined}>
                <span class="key" aria-hidden="true">{numbered(here)}</span>
                {p.step === here ? <span>{p.walk.current.title || `Step ${here}`}</span> : <a href={`/p/${slug}/${here}`} data-swap>{p.walk.current.title || `Step ${here}`}</a>}
              </li>
            )}
          </ol>
        </div>
      </details>
    </nav>
    </>
  );
};

/** Everything a reader may want about a step but does not need, behind one line. */
const More = ({ title, children }: { title: string; children: Child }) => (
  <div class="panels">
    <Panel title={title}><div class="panels">{children}</div></Panel>
  </div>
);

/** The edition and the day's date, above the title of the day's story. */
const TodayLine = ({ edition, date }: { edition: string; date: string }) => (
  <p class="eyebrow">Today’s Crossroads {edition}<span class="dot-between" aria-hidden="true">·</span><time>{date}</time></p>
);

const ask = (stamp: Stamp) => (stamp === 'DOCUMENTED' ? 'What would you have done?' : 'What do you do?');

export const DecideView = (p: {
  passage: PassageRecord;
  walk: Replay;
  junction: JunctionDoc;
  ai: AiCapability;
  signedIn: boolean;
  glossary?: Answer<unknown>;
  /** Set on the day's own page, where the story's title comes first. */
  today?: { edition: string; date: string; minutes: number };
}) => {
  const { doc, slug } = p.passage;
  const step = p.walk.steps.length + 1;
  const closing = !p.junction.choices.length;
  return (
    <article class="column read arrive">
      <PreviewBar passage={p.passage} />
      <Trail passage={p.passage} walk={p.walk} step={step} edition={p.today?.edition} />
      {p.today && (
        <header class="cover">
          <h1 tabindex={-1} data-focus>{doc.title}</h1>
          {step === 1 && <p class="standfirst">{doc.standfirst}</p>}
          <p class="meta cues">
            <StampMark stamp={doc.stamp} isSeed={p.passage.isSeed} />
            <span>By <Byline author={p.passage.author} /></span>
            <span>{p.today.minutes} minutes</span>
            <time>{p.today.date}</time>
          </p>
        </header>
      )}
      <StepHeading junction={p.junction} focus={!p.today} under={!!p.today} quiet={!!p.today && step === 1} />
      <Prose md={p.junction.body} citations={doc.citations.length} />
      <StateList vars={doc.state} state={p.walk.state} />
      {!closing && (
        <>
          <h2 class="ask">{ask(doc.stamp)}</h2>
          <ChoiceForm action={`/p/${slug}/choose`} choices={p.junction.choices} vars={doc.state} state={p.walk.state} hidden={{ step: String(step) }} />
          {step > 1 && <Rewind slug={slug} keep={step - 2} label="Go back" />}
        </>
      )}
      <More title="Sources and notes">
        <Sources citations={doc.citations} only={citationMarks(p.junction.body)} />
        <AiTool ai={p.ai} feature="glossary" fields={{ junction: p.junction.id }} signedIn={p.signedIn} cached={p.glossary} />
      </More>
      {closing && (
        <div class="actions">
          {step > 1 && <Rewind slug={slug} keep={step - 2} label="Go back" />}
          <a class="btn primary" href={`/p/${slug}/end`} data-swap data-next>See your result</a>
        </div>
      )}
    </article>
  );
};

const Rewind = ({ slug, keep, label }: { slug: string; keep: number; label: string }) => (
  <form class="rewind" method="post" action={`/p/${slug}/rewind`} data-swap>
    <input type="hidden" name="keep" value={String(keep)} />
    <button class="quiet" data-rewind aria-keyshortcuts="R">{label}</button>
  </form>
);

export const OutcomeView = (p: {
  passage: PassageRecord;
  walk: Replay;
  step: Step;
  number: number;
  split: Split;
  /** The reader's first choice at this step, and what they said drove it. */
  first: { choice: string; reason: string | null } | null;
  other: OtherSide | null;
  links: Backlink[];
}) => {
  const { doc, slug } = p.passage;
  const { junction, choice, before, after } = p.step;
  const last = p.number === p.walk.steps.length && !p.walk.current;
  const told = choice.outcome.trim() !== '';
  const position = junction.choices.indexOf(choice) + 1;
  const remark = callout(standing(junction.choices, choice.id, p.split));
  const changes = diffState(doc.state, before, after);
  const changed = doc.state.filter((v) => changes.some((c) => c.label === v.label));
  return (
    <article class="column read">
      <PreviewBar passage={p.passage} />
      <Trail passage={p.passage} walk={p.walk} step={p.number} />
      <StepHeading junction={junction} />
      <details class="fold again">
        <summary>Read this step again</summary>
        <Prose md={junction.body} citations={doc.citations.length} />
      </details>
      <div class="choice taken" tabindex={told ? undefined : -1} data-focus={told ? undefined : true}>
        <span class="label">{choice.label}<span class="tag">Your choice</span></span>
      </div>
      <StateList vars={changed} state={after} changes={changes} />
      {told && (
        <section class="outcome" tabindex={-1} data-focus aria-labelledby="next">
          <h2 id="next">What happened next</h2>
          <Prose md={choice.outcome} citations={doc.citations.length} />
        </section>
      )}
      {last && !choice.ending && <p class="notice">This choice does not lead anywhere yet.</p>}
      {p.split.total > 0 && (
        <section class="crowd">
          <h2>What other readers did</h2>
          <Splits choices={junction.choices} chosen={choice.id} first={p.first?.choice} split={p.split} showRecord={doc.stamp === 'DOCUMENTED'} />
          {remark && <p class="remark">{remark}</p>}
        </section>
      )}
      {p.first?.choice === choice.id && <Why slug={slug} step={p.number} reason={p.first.reason} other={p.other} />}
      <More title="Other paths and sources">
        <Connections id={junction.id} links={p.links} choiceNumber={position} drawer />
        <Sources citations={doc.citations} only={[...citationMarks(junction.body), ...citationMarks(choice.outcome)]} />
        <p class="colophon">
          <a href={`/j/${junction.id}`}>Permanent page</a>
          <a href={`/report?type=junction&id=${junction.id}`}>Report</a>
        </p>
      </More>
      <div class="actions">
        <Rewind slug={slug} keep={p.number - 1} label="Choose again" />
        {last ? (
          <a class="btn primary" href={`/p/${slug}/end`} data-swap data-next>See your result</a>
        ) : (
          <a class="btn primary" href={`/p/${slug}/${p.number + 1}`} data-swap data-next>Continue</a>
        )}
      </div>
    </article>
  );
};

/** One optional question. Once it is answered or skipped, the reader hears from the other side. */
const Why = (p: { slug: string; step: number; reason: string | null; other: OtherSide | null }) => (
  <section class="why" id="why">
    {p.reason === null ? (
      <form method="post" action={`/p/${p.slug}/reason`} data-part="why">
        <input type="hidden" name="step" value={String(p.step)} />
        <h2 id="why-ask">What drove your choice?</h2>
        <div class="tags" role="group" aria-labelledby="why-ask">
          {Object.entries(REASONS).map(([key, label]) => <button class="chip" name="reason" value={key}>{label}</button>)}
          <button class="quiet" name="reason" value="skip">Skip</button>
        </div>
      </form>
    ) : (
      <>
        {Object.hasOwn(REASONS, p.reason) && <p class="meta">You said ‘{REASONS[p.reason as keyof typeof REASONS]}’.</p>}
        <p class="heard">
          {p.other && Object.hasOwn(REASONS, p.other.reason)
            ? `Readers who chose differently most often said ‘${REASONS[p.other.reason as keyof typeof REASONS]}’ (${p.other.n} of ${p.other.of}).`
            : 'Nobody who chose differently has said why yet.'}
        </p>
      </>
    )}
  </section>
);

export const CoverView = (p: { passage: PassageRecord; summary: PassageSummary; run: Run | null; walk: Replay; saved: boolean; links: Backlink[]; preview: boolean }) => {
  const { passage, walk, summary } = p;
  const { doc } = passage;
  const started = walk.steps.length > 0;
  const opening = `/p/${passage.slug}/${walk.finished ? 'end' : walk.steps.length + 1}`;
  return (
    <article class="column">
      {p.preview && <PreviewBar passage={passage} />}
      <div class="cover">
          {(doc.setting || doc.domain) && <p class="eyebrow">{doc.setting || doc.domain}</p>}
          <h1 tabindex={-1} data-focus>{doc.title || 'Untitled story'}</h1>
          <p class="standfirst">{doc.standfirst}</p>
          <p class="meta cues">
            <StampMark stamp={doc.stamp} isSeed={passage.isSeed} />
            <span>By <Byline author={passage.author} /></span>
            <span>{minutes(summary)} minutes</span>
          </p>
          <div class="onward">
            <a class="btn primary" href={opening} data-next>{walk.finished ? 'See your result' : started ? `Continue at step ${walk.steps.length + 1}` : 'Start reading'}</a>
            <SaveButton type="passage" id={passage.id} saved={p.saved} />
            {started && (
              <form method="post" action={`/p/${passage.slug}/restart`}><button class="quiet">Start again</button></form>
            )}
          </div>
      </div>
      <Provenance stamp={doc.stamp} disclosure={doc.aiDisclosure} isSeed={passage.isSeed} />
      <div class="panels">
        <Sources citations={doc.citations} />
        {p.links.length > 0 && (
          <Panel title="Related stories" note={p.links.length}>
            <ul class="lines">
              {p.links.map((l) => <li><a href={`/j/${l.card.id}`}>{l.card.title}</a><span class="meta">{placeOf(l.card)}</span></li>)}
            </ul>
          </Panel>
        )}
      </div>
      <p class="colophon">
        <span>{PILLARS[doc.pillar]}{passage.publishedAt && `, ${formatDate(passage.publishedAt)}`}</span>
        <a href={`/report?type=passage&id=${passage.id}`}>Report</a>
      </p>
    </article>
  );
};

const SaveButton = ({ type, id, saved }: { type: 'passage' | 'junction'; id: string; saved: boolean }) => (
  <form method="post" action="/library/save">
    <input type="hidden" name="type" value={type} />
    <input type="hidden" name="id" value={id} />
    <button class="quiet">{saved ? 'Remove from Library' : 'Save to Library'}</button>
  </form>
);

export interface PathRow extends Standing {
  step: Step;
  number: number;
}
const PathList = ({ rows, slug, record, own }: { rows: PathRow[]; slug: string; record: boolean; own: boolean }) => (
  <ol class="path">
    {rows.map((r) => {
      const { junction, choice } = r.step;
      return (
        <li>
          <span class="key" aria-hidden="true">{numbered(r.number)}</span>
          <div>
            <h3>{own ? <a href={`/p/${slug}/${r.number}`} data-swap>{junction.title || `Step ${r.number}`}</a> : <a href={`/j/${junction.id}`}>{junction.title || `Step ${r.number}`}</a>}</h3>
            <p>{choice.label}{record && choice.onRecord && <span class="tag">What really happened</span>}</p>
            {r.total > 0 && <p class="n">{readersWho(r)} chose the same</p>}
          </div>
          {own && (
            <form method="post" action={`/p/${slug}/rewind`} data-swap>
              <input type="hidden" name="keep" value={String(r.number - 1)} />
              <button class="quiet" aria-label={`Go back to ${junction.title}`}>Go back</button>
            </form>
          )}
        </li>
      );
    })}
  </ol>
);

/** A way on from the end of a story, put as a question the reader does not know the answer to yet. */
export interface Door {
  ask: string;
  title: string;
  href: string;
  text: string;
  note: string;
}

export const EndView = (p: {
  passage: PassageRecord;
  walk: Replay;
  rows: PathRow[];
  run: Run;
  /** The result to copy. Drafts have none. */
  card: string | null;
  /** When the next edition arrives, if this story is today's. */
  until: number | null;
  ledger: Ledger;
  doors: Door[];
  following: boolean;
  links: Backlink[];
  ai: AiCapability;
  signedIn: boolean;
}) => {
  const { doc, slug } = p.passage;
  const recorded = p.rows.filter((r) => r.step.choice.onRecord).length;
  const open = p.passage.status === 'published';
  return (
    <article class="column read">
      <PreviewBar passage={p.passage} />
      <Trail passage={p.passage} walk={p.walk} />
      <h1 tabindex={-1} data-focus>{instinct(p.rows.map((r) => r.step.choice.leans))}</h1>
      <p class="standfirst">
        You made {plural(p.rows.length, 'choice')}.
        {doc.stamp === 'DOCUMENTED' && ` You did what really happened ${recorded === 0 ? 'at no step' : `at ${plural(recorded, 'step')}`}.`}
      </p>
      {p.card && (
        <section class="result">
          <pre data-copy-text>{p.card}</pre>
          <div class="row">
            <button type="button" class="btn primary" data-copy data-js>Copy result</button>
            <p class="meta">◈ bold, ◇ careful, ○ neither. It gives nothing away.</p>
          </div>
        </section>
      )}
      {p.doors.length > 0 && (
        <nav class="next" aria-label="Where to go next">
          {p.doors.map((d) => (
            <a href={d.href}>
              <span class="meta">{d.ask}</span>
              <strong>{d.title}</strong>
              <span class="line">{d.text}</span>
              <span class="go">{d.note}</span>
            </a>
          ))}
        </nav>
      )}
      {(p.until || open) && (
        <div class="later">
          {p.until && <Countdown until={p.until} />}
          {open && <Follow slug={slug} on={p.following} signedIn={p.signedIn} />}
        </div>
      )}

      <div class="panels">
        <Panel title="Your path, step by step" note={plural(p.rows.length, 'choice')}>
          {p.run.rewinds > 0 && <p class="hint">You went back {plural(p.run.rewinds, 'time')}. We only count your first choices.</p>}
          <PathList rows={p.rows} slug={slug} record={doc.stamp === 'DOCUMENTED'} own />
          <StateList vars={doc.state} state={p.walk.state} />
          <form method="post" action={`/p/${slug}/restart`}><button class="quiet">Read this one again</button></form>
        </Panel>
        <Panel title="Your Instinct Profile" note={`${plural(p.ledger.finished, 'story', 'stories')} finished`}>
          <Profile ledger={p.ledger} />
          <p class="hint">It changes with your next story. <a href="/ledger" data-drawer>See how it works</a></p>
        </Panel>
        {(p.links.length > 0 || open) && (
          <Panel title="Other paths" note={p.links.length || undefined}>
            {p.links.length > 0 && (
              <ul class="lines">
                {p.links.map((l) => (
                  <li><a href={`/j/${l.card.id}`} data-drawer>{l.card.title}</a><span class="meta">{stampText(l.card)}, {placeOf(l.card)}</span></li>
                ))}
              </ul>
            )}
            {open && p.rows.length > 0 && (
              <form class="notice-more" method="get" action="/create/fork">
                <label for="f-from">Would you have noticed something else? Choose the moment and add your own version.</label>
                <div class="search-line">
                  <select id="f-from" name="from">
                    {p.rows.map((r, i) => <option value={r.step.junction.id} selected={i === p.rows.length - 1}>{r.number}. {r.step.junction.title || 'Untitled step'}</option>)}
                  </select>
                  <button class="btn">Add a Fork</button>
                </div>
              </form>
            )}
          </Panel>
        )}
        <AiTool ai={p.ai} feature="debrief" fields={{ passage: slug }} signedIn={p.signedIn} />
      </div>
    </article>
  );
};

/** One press to hear about new Forks. A signed-out reader is asked to sign in, and the request is kept for them. */
const Follow = ({ slug, on, signedIn }: { slug: string; on: boolean; signedIn: boolean }) => (
  <form class="follow" id="follow" method="post" action={`/p/${slug}/follow`} data-part={signedIn ? 'follow' : undefined}>
    <input type="hidden" name="on" value={on && signedIn ? '0' : '1'} />
    {on && signedIn && <p class="meta">We will put new Forks of this story in your Library.</p>}
    <button class="quiet">{!on ? 'Notify me when new Forks arrive' : signedIn ? 'Stop notifying me' : 'Sign in to hear about new Forks'}</button>
  </form>
);

/** Somebody else's path, opened from a shared link. */
export const SharedPathView = (p: { passage: PassageRecord; rows: PathRow[] }) => (
  <article class="column read">
    <h1>One path through {p.passage.doc.title}</h1>
    <p class="standfirst">{p.passage.doc.standfirst}</p>
    <div class="onward"><a class="btn primary" href={`/p/${p.passage.slug}`}>Read it yourself first</a></div>
    <div class="panels">
      <Panel title="Show the path" note="This gives away the choices">
        <PathList rows={p.rows} slug={p.passage.slug} record={p.passage.doc.stamp === 'DOCUMENTED'} own={false} />
      </Panel>
    </div>
  </article>
);

/** A step or Fork on its own page, with every link in and out. */
export const JunctionPage = (p: {
  record: JunctionRecord;
  citations: { title: string; publisher: string; url: string; date: string }[];
  chosen: number | null;
  picked: string | null;
  split: Split;
  links: Backlink[];
  saved: boolean;
  share: string | null;
  ai: AiCapability;
  signedIn: boolean;
  mine: boolean;
}) => {
  const { card, choices, fork } = p.record;
  const chosen = p.chosen ? choices[p.chosen - 1] : undefined;
  const id = `${card.id}-`;
  const early = !(chosen || fork || !choices.length);
  return (
    <article class="column read">
      {card.status !== 'published' && (
        <p class="preview-bar">
          <span>Preview. This is not public yet.</span>
          {p.mine && fork && <a href={`/create/fork/${card.id}`}>Back to writing</a>}
        </p>
      )}
      <div class="strip"><p>
        <StampMark stamp={card.stamp} isSeed={card.isSeed} />
        {fork?.parent ? (
          <span>{{ FORKS_INTO: 'Branches off', CONTRADICTS: 'Disagrees with', REFERENCES: 'Mentions' }[fork.parent.type]} <a href={`/j/${fork.parent.id}`}>{fork.parent.title}</a></span>
        ) : card.passage ? (
          <span>From <a href={`/p/${card.passage.slug}`}>{card.passage.title}</a></span>
        ) : <span>Fork</span>}
      </p></div>
      <StepHeading junction={card} focus />
      <p class="meta">
        {fork ? 'Fork by' : 'By'} <Byline author={card.author} />{fork && card.domain && `, ${card.domain}`}
      </p>
      {forkParts({ body: card.body, decision: fork?.decision ?? '', outcome: fork?.outcome ?? '' }).map((x) => (
        <>
          {x.heading && <h2>{x.heading}</h2>}
          <Prose md={x.text} citations={p.citations.length} prefix={id} />
        </>
      ))}
      {choices.length > 0 && (
        <>
          <h2 class="ask">{fork ? 'What next?' : ask(card.stamp)}</h2>
          {chosen ? (
            <>
              <Splits choices={choices} chosen={p.picked === chosen.id ? chosen.id : undefined} first={p.picked ?? undefined} split={p.split} showRecord={card.stamp === 'DOCUMENTED'} />
              {chosen.outcome.trim() && (
                <section class="outcome" tabindex={-1} data-focus aria-labelledby={`${id}next`}>
                  <h2 id={`${id}next`}>What happened next</h2>
                  <Prose md={chosen.outcome} citations={p.citations.length} prefix={id} />
                </section>
              )}
              {choices.length > 1 && (
                <p class="meta">
                  Read the other outcomes: {choices.map((c, i) => c !== chosen && <a href={`/j/${card.id}/o/${i + 1}`} data-swap>{c.label}</a>).filter(Boolean).flatMap((x, i) => (i ? ['; ', x] : [x]))}
                </p>
              )}
            </>
          ) : (
            <ChoiceForm action={`/j/${card.id}/choose`} choices={choices} hidden={{}} />
          )}
        </>
      )}
      <div class="onward">
        {!fork && <a class="btn" href={`/p/${card.passage!.slug}`}>Read the whole story</a>}
        <SaveButton type="junction" id={card.id} saved={p.saved} />
        {p.mine && fork && <a class="quiet" href={`/create/fork/${card.id}`}>Edit or export</a>}
      </div>
      <Provenance stamp={card.stamp} disclosure={card.aiDisclosure} isSeed={card.isSeed} />
      <div class="panels">
        {early
          ? p.links.length > 0 && (
              <Panel title="Related stories" note="These may give away what happened">
                <ul class="lines">{p.links.map((l) => <li><a href={`/j/${l.card.id}`}>{l.card.title}</a><span class="meta">{EDGE_LABEL[l.type][l.direction]}, {placeOf(l.card)}</span></li>)}</ul>
              </Panel>
            )
          : <Connections id={card.id} links={p.links} choiceNumber={p.chosen ?? undefined} leads />}
        <Sources citations={p.citations} prefix={id} only={fork ? undefined : citationMarks([card.body, chosen?.outcome ?? ''].join(' '))} />
        <AiTool ai={p.ai} feature="crosslinks" fields={{ junction: card.id }} signedIn={p.signedIn} />
        {p.share && <CopyText text={p.share} />}
      </div>
      <p class="colophon"><a href={`/report?type=junction&id=${card.id}`}>Report</a></p>
    </article>
  );
};

/** The day's story, once this reader has been to the end of it. */
export const TodayDoneView = (p: { edition: string; date: string; until: number; passage: PassageRecord; others: PassageSummary[] }) => (
  <article class="column read">
    <header class="cover">
      <TodayLine edition={p.edition} date={p.date} />
      <h1 tabindex={-1} data-focus>{p.passage.doc.title}</h1>
      <p class="standfirst">You have finished today’s story.</p>
      <div class="onward"><a class="btn primary" href={`/p/${p.passage.slug}/end`} data-next>See your result</a></div>
      <Countdown until={p.until} />
    </header>
    {p.others.length > 0 && (
      <>
        <h2>More to read</h2>
        <ul class="entries">{p.others.map((s) => <PassageRow p={s} />)}</ul>
      </>
    )}
  </article>
);

/** The Starter page: a question, one line about the site, two buttons, today's edition and a picture. It always fits on one screen. */
export const StarterView = ({ teaser }: { teaser: { edition: string; line: string } | null }) => (
  <div class="opening shell">
    <div class="opening-text">
      <h1>What would you have done?</h1>
      <p class="lead">Read a short story, make the hard choice, then see what others did.</p>
      <div class="opening-actions">
        <a class="btn primary" href="/today">Start reading</a>
        <a class="btn" href="/create">Create</a>
      </div>
      <p class="meta">{teaser ? <>Edition {teaser.edition}<span class="dot-between" aria-hidden="true"> · </span>{teaser.line}</> : 'Free to read. No account needed.'}</p>
    </div>
    <figure class="plate">
      <div class="frame">
        <canvas data-art role="img" aria-label="A bay under a full moon. A road divides at a signpost. One way goes down to a harbour village, and the other climbs a headland to a tower with its lamp lit. A person with a lantern has stopped where the roads part."></canvas>
        <button type="button" class="still" data-motion hidden><span>Pause motion</span></button>
      </div>
    </figure>
  </div>
);
