import type { AiCapability, Answer } from '../ai/service';
import { PILLARS } from '../config';
import type { Backlink, JunctionRecord } from '../db/junctions';
import { minutes, type PassageRecord, type PassageSummary } from '../db/passages';
import type { Run, Split } from '../db/runs';
import { describeCondition, diffState, initialState, isOpen, type Replay, type State, type Step, stepsAhead } from '../lib/engine';
import { citationMarks } from '../lib/markdown';
import type { Choice, JunctionDoc, Stamp, StateVar } from '../lib/schema';
import { forkParts, isAutoTitle } from '../lib/naming';
import { formatDate, numbered, plural, stampText } from '../lib/text';
import { AiTool } from './ai';
import { Byline, Connections, CopyText, EDGE_LABEL, outOf, Panel, PassageRow, placeOf, Prose, Provenance, Sources, Splits, StampMark, StateList } from './parts';

/** Choices before the reader has committed: real buttons in a real form, so they work without scripts. */
export const ChoiceForm = (p: {
  action: string;
  choices: Choice[];
  vars?: StateVar[];
  state?: State;
  hidden: Record<string, string>;
}) => (
  <form method="post" action={p.action} data-swap class="choose">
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

/** What this step is called on the page, or nothing when its title only repeats the text below it. */
const StepHeading = ({ junction: j, focus }: { junction: Pick<JunctionDoc, 'title' | 'body'>; focus?: boolean }) => (
  <h1 class={isAutoTitle(j.title, j.body) ? 'sr' : undefined} tabindex={focus ? -1 : undefined} data-focus={focus}>{j.title || 'Untitled step'}</h1>
);

/** The line above a step's title: the story it belongs to. */
const StoryLine = ({ passage: p }: { passage: PassageRecord }) => <p class="eyebrow"><a href={`/p/${p.slug}`}>{p.doc.title || 'Untitled story'}</a></p>;

/** Shown to the author while they play through their own draft. */
export const PreviewBar = ({ passage: p }: { passage: PassageRecord }) =>
  p.status === 'published' ? null : (
    <p class="preview-bar">
      <span>Preview. Your choices here are not counted.</span>
      <a href={`/studio/passage/${p.id}`}>Back to writing</a>
    </p>
  );

/**
 * The strip above a step: the type of story and how far in the reader is. It opens to show the path. The total is the
 * longest way the story can still go from here, so it may fall when a choice leads to a shorter ending.
 */
export const Trail = (p: { passage: PassageRecord; walk: Replay; step?: number }) => {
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
          <StampMark stamp={doc.stamp} isSeed={isSeed} />
          <span class="where">{p.step ? `Step ${p.step} of ${total}` : 'The end'}</span>
        </summary>
        <div class="so-far">
          <p>From <a href={`/p/${slug}`}>{doc.title}</a></p>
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

const ask = (stamp: Stamp) => (stamp === 'DOCUMENTED' ? 'What would you have done?' : 'What do you do?');

export const DecideView = (p: {
  passage: PassageRecord;
  walk: Replay;
  junction: JunctionDoc;
  forks: number;
  ai: AiCapability;
  signedIn: boolean;
  glossary?: Answer<unknown>;
}) => {
  const { doc, slug } = p.passage;
  const step = p.walk.steps.length + 1;
  const closing = !p.junction.choices.length;
  return (
    <article class="column read arrive">
      <PreviewBar passage={p.passage} />
      <Trail passage={p.passage} walk={p.walk} step={step} />
      <StoryLine passage={p.passage} />
      <StepHeading junction={p.junction} focus />
      <Prose md={p.junction.body} citations={doc.citations.length} />
      <StateList vars={doc.state} state={p.walk.state} />
      {closing ? (
        <div class="onward">
          <a class="btn primary" href={`/p/${slug}/end`} data-swap data-next>See your whole path</a>
          {step > 1 && <Rewind slug={slug} keep={step - 2} label="Rewind" />}
        </div>
      ) : (
        <>
          <h2 class="ask">{ask(doc.stamp)}</h2>
          <ChoiceForm action={`/p/${slug}/choose`} choices={p.junction.choices} vars={doc.state} state={p.walk.state} hidden={{ step: String(step) }} />
        </>
      )}
      {!closing && (step > 1 || p.forks > 0) && (
        <div class="under-choices">
          {step > 1 && <Rewind slug={slug} keep={step - 2} label="Rewind" />}
          {p.forks > 0 && <p class="hint">{p.forks === 1 ? 'Another writer has' : `${p.forks} other writers have`} added a different path here. You can read {p.forks === 1 ? 'it' : 'them'} after you choose.</p>}
        </div>
      )}
      <div class="panels">
        <Sources citations={doc.citations} only={citationMarks(p.junction.body)} />
        <AiTool ai={p.ai} feature="glossary" fields={{ junction: p.junction.id }} signedIn={p.signedIn} cached={p.glossary} />
      </div>
    </article>
  );
};

const Rewind = ({ slug, keep, label }: { slug: string; keep: number; label: string }) => (
  <form method="post" action={`/p/${slug}/rewind`} data-swap>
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
  first?: string;
  links: Backlink[];
  share: string;
}) => {
  const { doc, slug } = p.passage;
  const { junction, choice, before, after } = p.step;
  const last = p.number === p.walk.steps.length && !p.walk.current;
  const told = choice.outcome.trim() !== '';
  const position = junction.choices.indexOf(choice) + 1;
  return (
    <article class="column read">
      <PreviewBar passage={p.passage} />
      <Trail passage={p.passage} walk={p.walk} step={p.number} />
      <StoryLine passage={p.passage} />
      <StepHeading junction={junction} />
      <Prose md={junction.body} citations={doc.citations.length} />
      <h2 class="ask">{ask(doc.stamp)}</h2>
      <Splits choices={junction.choices} chosen={choice.id} first={p.first} split={p.split} showRecord={doc.stamp === 'DOCUMENTED'} />
      {told && (
        <section class="outcome" tabindex={-1} data-focus aria-labelledby="next">
          <h2 id="next">What happened next</h2>
          <Prose md={choice.outcome} citations={doc.citations.length} />
        </section>
      )}
      {last && !choice.ending && <p class="notice">This choice does not lead anywhere yet.</p>}
      <StateList vars={doc.state} state={after} changes={diffState(doc.state, before, after)} />
      <div class="onward" tabindex={told ? undefined : -1} data-focus={!told}>
        {last ? (
          <a class="btn primary" href={`/p/${slug}/end`} data-swap data-next>See your whole path</a>
        ) : (
          <a class="btn primary" href={`/p/${slug}/${p.number + 1}`} data-swap data-next>Continue</a>
        )}
        <Rewind slug={slug} keep={p.number - 1} label="Rewind" />
      </div>
      <div class="panels">
        <Connections id={junction.id} links={p.links} choiceNumber={position} drawer />
        <Sources citations={doc.citations} only={[...citationMarks(junction.body), ...citationMarks(choice.outcome)]} />
        <CopyText text={p.share} />
      </div>
      <p class="colophon">
        <a href={`/j/${junction.id}`}>Permanent page</a>
        <a href={`/report?type=junction&id=${junction.id}`}>Report</a>
      </p>
    </article>
  );
};

export const CoverView = (p: { passage: PassageRecord; summary: PassageSummary; run: Run | null; walk: Replay; saved: boolean; links: Backlink[]; preview: boolean }) => {
  const { passage, walk, summary } = p;
  const { doc } = passage;
  const started = walk.steps.length > 0;
  const opening = `/p/${passage.slug}/${walk.finished ? 'end' : walk.steps.length + 1}`;
  return (
    <article class="column cover-page">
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
            <a class="btn primary" href={opening} data-next>{walk.finished ? 'See your path' : started ? `Continue at step ${walk.steps.length + 1}` : 'Start reading'}</a>
            <SaveButton type="passage" id={passage.id} saved={p.saved} />
            {started && (
              <form method="post" action={`/p/${passage.slug}/restart`}><button class="quiet">Start again</button></form>
            )}
          </div>
      </div>
      <Provenance stamp={doc.stamp} disclosure={doc.aiDisclosure} isSeed={passage.isSeed} />
      <div class="panels">
        {doc.state.length > 0 && !started && (
          <Panel title="What you will need to watch" note={doc.state.length}>
            <StateList vars={doc.state} state={initialState(doc.state)} />
          </Panel>
        )}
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

export const SaveButton = ({ type, id, saved }: { type: 'passage' | 'junction'; id: string; saved: boolean }) => (
  <form method="post" action="/library/save">
    <input type="hidden" name="type" value={type} />
    <input type="hidden" name="id" value={id} />
    <button class="quiet">{saved ? 'Remove from Library' : 'Save to Library'}</button>
  </form>
);

export interface PathRow {
  step: Step;
  number: number;
  share: number;
  total: number;
  seed: number;
  same: boolean;
}
export const PathList = ({ rows, slug, record, own }: { rows: PathRow[]; slug: string; record: boolean; own: boolean }) => (
  <ol class="path">
    {rows.map((r) => {
      const { junction, choice } = r.step;
      return (
        <li>
          <span class="key" aria-hidden="true">{numbered(r.number)}</span>
          <div>
            <h3>{own ? <a href={`/p/${slug}/${r.number}`} data-swap>{junction.title || `Step ${r.number}`}</a> : <a href={`/j/${junction.id}`}>{junction.title || `Step ${r.number}`}</a>}</h3>
            <p>{choice.label}{record && choice.onRecord && <span class="tag">What really happened</span>}</p>
            <p class="n">{r.share}% of {outOf(r)} chose the same{!r.same && '. More readers chose something else'}</p>
          </div>
          {own && (
            <form method="post" action={`/p/${slug}/rewind`} data-swap>
              <input type="hidden" name="keep" value={String(r.number - 1)} />
              <button class="quiet" aria-label={`Rewind to ${junction.title}`}>Rewind</button>
            </form>
          )}
        </li>
      );
    })}
  </ol>
);

export const EndView = (p: {
  passage: PassageRecord;
  walk: Replay;
  rows: PathRow[];
  run: Run;
  code: string;
  share: string;
  next: PassageSummary | null;
  links: Backlink[];
  ai: AiCapability;
  signedIn: boolean;
}) => {
  const { doc, slug } = p.passage;
  const apart = p.rows.filter((r) => !r.same).length;
  const recorded = p.rows.filter((r) => r.step.choice.onRecord).length;
  return (
    <article class="column read">
      <PreviewBar passage={p.passage} />
      <Trail passage={p.passage} walk={p.walk} />
      <h1 tabindex={-1} data-focus>Your path</h1>
      <p class="standfirst">
        {apart === 0
          ? `At every step, you made the most popular choice.`
          : `At ${apart} of ${plural(p.rows.length, 'step')}, you did not make the most popular choice.`}
        {doc.stamp === 'DOCUMENTED' && ` You did what really happened ${recorded === 0 ? 'at no step' : `at ${plural(recorded, 'step')}`}.`}
      </p>
      {(p.run.rewinds > 0 || p.rows.some((r) => r.seed)) && (
        <p class="hint">
          {p.run.rewinds > 0 && `You went back ${plural(p.run.rewinds, 'time')}. We only count your first choices. `}
          {p.rows.some((r) => r.seed) && 'The site is new, so these figures are partly illustrative.'}
        </p>
      )}
      <h2 class="sr">Step by step</h2>
      <PathList rows={p.rows} slug={slug} record={doc.stamp === 'DOCUMENTED'} own />
      <StateList vars={doc.state} state={p.walk.state} />
      <div class="onward">
        {p.next && <a class="btn primary" href={`/p/${p.next.slug}`}>Read another story</a>}
        <form method="post" action={`/p/${slug}/restart`}><button class="quiet">Read this one again</button></form>
      </div>
      {p.next && <p class="hint">Next: {p.next.title}, {minutes(p.next)} minutes.</p>}
      <div class="panels">
        <AiTool ai={p.ai} feature="debrief" fields={{ passage: slug }} signedIn={p.signedIn} />
        {p.links.length > 0 && (
          <Panel title="Other paths along the way" note={p.links.length}>
            <ul class="lines">
              {p.links.map((l) => (
                <li><a href={`/j/${l.card.id}`} data-drawer>{l.card.title}</a><span class="meta">{stampText(l.card)}, {placeOf(l.card)}</span></li>
              ))}
            </ul>
          </Panel>
        )}
        <CopyText text={p.share} />
      </div>
    </article>
  );
};

/** Somebody else's path, opened from a shared link. */
export const SharedPathView = (p: { passage: PassageRecord; rows: PathRow[]; finished: boolean }) => (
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
          {p.mine && fork && <a href={`/studio/fork/${card.id}`}>Back to writing</a>}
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
                  Read the other outcomes: {choices.map((c, i) => c !== chosen && <a href={`/j/${card.id}/o/${i + 1}`} data-swap>{`choice ${i + 1}`}</a>).filter(Boolean).flatMap((x, i) => (i ? [', ', x] : [x]))}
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
        {p.mine && fork && <a class="quiet" href={`/studio/fork/${card.id}`}>Edit or export</a>}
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

/**
 * The front page answers three questions in order: what this is, what to press and what it is like. The last is
 * answered with the real thing: the first step of today's story, ready to be decided on the spot.
 */
export const HomeView = (p: {
  now: number;
  today: PassageRecord | null;
  summary: PassageSummary | null;
  walk: Replay | null;
  others: PassageSummary[];
}) => {
  const { today, walk, summary } = p;
  const steps = walk?.steps.length ?? 0;
  const here = walk && !walk.finished ? walk.current : null;
  const begin = today && here ? `/p/${today.slug}/${steps + 1}` : p.others[0] ? `/p/${p.others[0].slug}` : '/explore';
  return (
    <div class="shell home">
      <section class="hero">
        <div class="hero-text">
          <h1>What would you have done?</h1>
          <p class="lead">Short stories that stop at a hard decision. You choose, then see what happened and what others did.</p>
          <div class="row">
            <a class="btn primary" href={begin}>{here && steps ? 'Carry on reading' : 'Start reading'}</a>
            <a class="btn" href="/studio">Create</a>
          </div>
          <p class="meta">Free to read. No account needed.</p>
        </div>
        <figure class="plate">
          <div class="mount"><div class="frame"><canvas data-art="hero" width={264} height={204} role="img" aria-label="A bay under a full moon. A road divides at a signpost. One way goes down to a harbour village, and the other climbs a headland to a tower with its lamp lit. A person with a lantern has stopped where the roads part."></canvas></div></div>
          <button type="button" class="quiet" data-motion hidden>Pause motion</button>
        </figure>
      </section>

      <section class="today" id="today" aria-labelledby="today-title" data-draw>
        {today && summary && walk ? (
          <div class="today-body">
            <div class="today-story" data-reveal>
              <h2 class="eyebrow" id="today-title">Today’s Crossroads<span class="dot-between" aria-hidden="true">·</span><time>{formatDate(p.now)}</time></h2>
              <h3><a href={`/p/${today.slug}`}>{today.doc.title}</a></h3>
              <p class="meta cues">
                <StampMark stamp={today.doc.stamp} isSeed={today.isSeed} />
                <span>{minutes(summary)} minutes</span>
                {here && <span>Step {steps + 1} of {steps + stepsAhead(today.doc, here.id)}</span>}
              </p>
              {here && !steps ? <Prose md={here.body} citations={0} /> : <p class="standfirst">{today.doc.standfirst}</p>}
            </div>
            <div class="today-step" data-reveal>
              {here && !steps ? (
                <>
                  <h4>{ask(today.doc.stamp)}</h4>
                  <ChoiceForm action={`/p/${today.slug}/choose`} choices={here.choices} vars={today.doc.state} state={walk.state} hidden={{ step: '1' }} />
                </>
              ) : here ? (
                <>
                  <h4>You are at step {steps + 1}</h4>
                  <a class="btn" href={begin}>Carry on</a>
                </>
              ) : (
                <>
                  <h4>You have finished this story</h4>
                  <a class="btn" href={`/p/${today.slug}/end`}>See your path</a>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <h2 class="eyebrow" id="today-title">Today’s Crossroads</h2>
            <p>There are no stories yet. <a href="/studio">Write the first one</a>.</p>
          </>
        )}
      </section>

      {p.others.length > 0 && (
        <section class="index" aria-labelledby="more-title" data-draw>
          <div class="index-head" data-reveal>
            <h2 id="more-title">More to read</h2>
            <a href="/explore">See all stories</a>
          </div>
          <ul class="entries two">{p.others.map((s) => <PassageRow p={s} />)}</ul>
        </section>
      )}
    </div>
  );
};
