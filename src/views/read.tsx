import type { AiCapability } from '../ai/service';
import { PILLARS } from '../config';
import type { Backlink, Card, JunctionRecord } from '../db/junctions';
import { minutes, type PassageRecord, type PassageSummary } from '../db/passages';
import type { Run, ShelfItem, Split } from '../db/runs';
import { describeCondition, diffState, initialState, isOpen, type Replay, type State, type Step } from '../lib/engine';
import { citationMarks } from '../lib/markdown';
import type { Choice, JunctionDoc, Stamp, StateVar } from '../lib/schema';
import { formatDate, formatDay, plural, stampText } from '../lib/text';
import { AiTool } from './ai';
import { Byline, Connections, CopyText, PassageRow, placeOf, Prose, Provenance, shareOf, outOf, Sources, Splits, stampClass, StampMark, StateList } from './parts';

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
              <span class="key" aria-hidden="true">{i + 1}</span>
              <span class="label">
                {c.label}
                {!open && <span class="tag">{c.requires.map((r) => describeCondition(p.vars ?? [], r)).join('. ')}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  </form>
);

/**
 * The vein: the reader's path so far. Each step shows a stub for every option that was open, and only the one
 * taken carries on. Its line is solid, dashed or dotted to match the stamp.
 */
export const Vein = (p: { passage: PassageRecord; walk: Replay; step?: number }) => (
  <nav class={`vein ${stampClass(p.passage.doc.stamp)}`} aria-label="Your path so far">
    <p><a href={`/p/${p.passage.slug}`}>{p.passage.doc.title}</a></p>
    <ol>
      {p.walk.steps.map((s, i) => {
        const taken = s.junction.choices.indexOf(s.choice);
        return (
          <li aria-current={p.step === i + 1 ? 'step' : undefined}>
            <span class="stubs" aria-hidden="true">{s.junction.choices.map((_, n) => <i class={n === taken ? 'taken' : undefined}></i>)}</span>
            <a href={`/p/${p.passage.slug}/${i + 1}`} data-swap>{s.junction.title}</a>
            <span class="sr">, choice {taken + 1} taken</span>
          </li>
        );
      })}
      {p.walk.current && (
        <li class="here" aria-current={p.step === p.walk.steps.length + 1 ? 'step' : undefined}>
          <span class="stubs" aria-hidden="true">{p.walk.current.choices.map(() => <i></i>)}</span>
          {p.step === p.walk.steps.length + 1 ? p.walk.current.title : <a href={`/p/${p.passage.slug}/${p.walk.steps.length + 1}`} data-swap>{p.walk.current.title}</a>}
        </li>
      )}
    </ol>
  </nav>
);

const ask = (stamp: Stamp) => (stamp === 'DOCUMENTED' ? 'What would you have done?' : 'What do you do?');

export const DecideView = (p: {
  passage: PassageRecord;
  walk: Replay;
  junction: JunctionDoc;
  forks: number;
  ai: AiCapability;
  signedIn: boolean;
  glossary?: unknown;
}) => {
  const { doc, slug } = p.passage;
  const step = p.walk.steps.length + 1;
  return (
    <div class="leaf">
      <Vein passage={p.passage} walk={p.walk} step={step} />
      <article>
        <h1 tabindex={-1} data-focus>{p.junction.title}</h1>
        <Prose md={p.junction.body} citations={doc.citations.length} />
        <h2 class="ask">{ask(doc.stamp)}</h2>
        <ChoiceForm action={`/p/${slug}/choose`} choices={p.junction.choices} vars={doc.state} state={p.walk.state} hidden={{ step: String(step) }} />
        {p.forks > 0 && <p class="hint">{plural(p.forks, 'Fork')} from here will open once you have chosen.</p>}
        {step > 1 && <Rewind slug={slug} keep={step - 2} label="Rewind one step" />}
      </article>
      <aside>
        <StateList vars={doc.state} state={p.walk.state} />
        <Sources citations={doc.citations} only={citationMarks(p.junction.body)} />
        <AiTool ai={p.ai} feature="glossary" fields={{ junction: p.junction.id }} signedIn={p.signedIn} cached={p.glossary} />
      </aside>
    </div>
  );
};

const Rewind = ({ slug, keep, label }: { slug: string; keep: number; label: string }) => (
  <form method="post" action={`/p/${slug}/rewind`} data-swap class="inline">
    <input type="hidden" name="keep" value={String(keep)} />
    <button class="link" data-rewind aria-keyshortcuts="R">{label}</button>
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
  const last = p.number === p.walk.steps.length && p.walk.finished;
  const position = junction.choices.indexOf(choice) + 1;
  return (
    <div class="leaf">
      <Vein passage={p.passage} walk={p.walk} step={p.number} />
      <article>
        <h1>{junction.title}</h1>
        <Prose md={junction.body} citations={doc.citations.length} />
        <h2 class="ask">{ask(doc.stamp)}</h2>
        <Splits choices={junction.choices} chosen={choice.id} first={p.first} split={p.split} showRecord={doc.stamp === 'DOCUMENTED'} />
        <section class="outcome" tabindex={-1} data-focus aria-label="What happened next">
          <Prose md={choice.outcome} citations={doc.citations.length} />
        </section>
        <div class="onward">
          {last ? (
            <a class="button primary" href={`/p/${slug}/end`} data-swap data-next>See your whole path</a>
          ) : (
            <a class="button primary" href={`/p/${slug}/${p.number + 1}`} data-swap data-next>Continue</a>
          )}
          <Rewind slug={slug} keep={p.number - 1} label="Rewind and choose again" />
        </div>
        <Connections id={junction.id} links={p.links} choiceNumber={position} drawer />
        <CopyText text={p.share} />
        <p class="meta">
          <a href={`/j/${junction.id}`}>Permanent page for this Junction</a> · <a href={`/report?type=junction&id=${junction.id}`}>Report</a>
        </p>
      </article>
      <aside>
        <StateList vars={doc.state} state={after} changes={diffState(doc.state, before, after)} />
        <Sources citations={doc.citations} only={[...citationMarks(junction.body), ...citationMarks(choice.outcome)]} />
      </aside>
    </div>
  );
};

export const CoverView = (p: { passage: PassageRecord; summary: PassageSummary; run: Run | null; walk: Replay; saved: boolean; links: Backlink[]; preview: boolean }) => {
  const { passage, walk, summary } = p;
  const { doc } = passage;
  const started = walk.steps.length > 0;
  const opening = `/p/${passage.slug}/${walk.finished ? 'end' : walk.steps.length + 1}`;
  return (
    <div class="leaf cover">
      <div class="gutter"></div>
      <article>
        {p.preview && <p class="notice">Preview. Only you can see this, and nothing you choose here is counted.</p>}
        <h1 tabindex={-1} data-focus>{doc.title}</h1>
        <p class="standfirst">{doc.standfirst}</p>
        <p class="meta">
          By <Byline author={passage.author} /> · {doc.domain}{doc.setting && ` · ${doc.setting}`} · {plural(doc.junctions.length, 'Junction')} · {minutes(summary)} minutes
        </p>
        <div class="onward">
          <a class="button primary" href={opening} data-next>{walk.finished ? 'See your path' : started ? `Continue at step ${walk.steps.length + 1}` : 'Begin'}</a>
          {started && (
            <form method="post" action={`/p/${passage.slug}/restart`} class="inline"><button class="link">Start again</button></form>
          )}
          <SaveButton type="passage" id={passage.id} saved={p.saved} />
        </div>
        <Provenance stamp={doc.stamp} disclosure={doc.aiDisclosure} isSeed={passage.isSeed} />
        {doc.stamp === 'DOCUMENTED' && (
          <p>History took one route. Where you take another, the outcome says so and brings you back to what is known.</p>
        )}
        <Sources citations={doc.citations} />
        {p.links.length > 0 && (
          <section class="connections">
            <h2>Other Passages this one touches</h2>
            <ul class="plain">
              {p.links.map((l) => <li><a href={`/j/${l.card.id}`}>{l.card.title}</a> <span class="meta">{placeOf(l.card)}</span></li>)}
            </ul>
          </section>
        )}
        <p class="meta">
          {passage.publishedAt && `Published ${formatDate(passage.publishedAt)} · `}{PILLARS[doc.pillar]} · <a href={`/report?type=passage&id=${passage.id}`}>Report</a>
        </p>
      </article>
      <aside>{!started && <StateList vars={doc.state} state={initialState(doc.state)} />}</aside>
    </div>
  );
};

export const SaveButton = ({ type, id, saved }: { type: 'passage' | 'junction'; id: string; saved: boolean }) => (
  <form method="post" action="/library/save" class="inline">
    <input type="hidden" name="type" value={type} />
    <input type="hidden" name="id" value={id} />
    <button class="link" aria-pressed={saved ? 'true' : 'false'}>{saved ? 'Saved to your Library' : 'Save to your Library'}</button>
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
      const taken = r.step.junction.choices.indexOf(r.step.choice);
      return (
        <li>
          <span class="stubs" aria-hidden="true">{r.step.junction.choices.map((_, n) => <i class={n === taken ? 'taken' : undefined}></i>)}</span>
          <div>
            <h3>{own ? <a href={`/p/${slug}/${r.number}`} data-swap>{r.step.junction.title}</a> : <a href={`/j/${r.step.junction.id}`}>{r.step.junction.title}</a>}</h3>
            <p>{r.step.choice.label}{record && r.step.choice.onRecord && <span class="tag">On record</span>}</p>
            <p class="n">{r.share}% of {outOf(r)} chose the same{!r.same && ', where most went another way'}</p>
          </div>
          {own && (
            <form method="post" action={`/p/${slug}/rewind`} data-swap class="inline">
              <input type="hidden" name="keep" value={String(r.number - 1)} />
              <button class="link" aria-label={`Rewind to ${r.step.junction.title}`}>Rewind to here</button>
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
    <div class="leaf">
      <Vein passage={p.passage} walk={p.walk} />
      <article>
        <h1 tabindex={-1} data-focus>Your path through {doc.title}</h1>
        <p class="standfirst">
          {apart === 0
            ? `You went with the largest group at every one of ${p.rows.length} Junctions.`
            : `You parted from the largest group at ${apart} of ${p.rows.length} Junctions.`}
          {doc.stamp === 'DOCUMENTED' && ` Your choices matched the record at ${recorded}.`}
          {p.run.rewinds > 0 && ` You rewound ${plural(p.run.rewinds, 'time')}; only your first choices are counted.`}
          {p.rows.some((r) => r.seed) && ' For now these splits lean on illustrative figures from launch.'}
        </p>
        <PathList rows={p.rows} slug={slug} record={doc.stamp === 'DOCUMENTED'} own />
        <CopyText text={p.share} />
        <AiTool ai={p.ai} feature="debrief" fields={{ passage: slug }} signedIn={p.signedIn} />
        {p.links.length > 0 && (
          <section class="connections">
            <h2>Detours along the way you came</h2>
            <ul class="plain">
              {p.links.map((l) => (
                <li><a href={`/j/${l.card.id}`} data-drawer>{l.card.title}</a> <span class="meta">{stampText(l.card)}, {placeOf(l.card)}</span></li>
              ))}
            </ul>
          </section>
        )}
        <form method="post" action={`/p/${slug}/restart`} class="inline"><button class="button">Walk it again</button></form>
        {p.next && (
          <section>
            <h2>Next, if you like</h2>
            <ul class="entries"><PassageRow p={p.next} /></ul>
          </section>
        )}
      </article>
      <aside><StateList vars={doc.state} state={p.walk.state} /></aside>
    </div>
  );
};

/** Somebody else's path, opened from a shared link. */
export const SharedPathView = (p: { passage: PassageRecord; rows: PathRow[]; finished: boolean }) => (
  <article class="column">
    <h1>One path through {p.passage.doc.title}</h1>
    <p class="standfirst">{p.passage.doc.standfirst}</p>
    <div class="onward"><a class="button primary" href={`/p/${p.passage.slug}`}>Walk it yourself first</a></div>
    <details>
      <summary>Show this path, which gives away the choices</summary>
      <PathList rows={p.rows} slug={p.passage.slug} record={p.passage.doc.stamp === 'DOCUMENTED'} own={false} />
    </details>
  </article>
);

/** A Junction or Fork on its own page, with every link in and out. */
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
  return (
    <div class="leaf single">
      <div class="gutter"></div>
      <article class={fork ? `fork ${stampClass(card.stamp)}` : undefined}>
        {card.status !== 'published' && <p class="notice">This entry is not public. Status: {card.status}.</p>}
        <h1 tabindex={-1} data-focus>{card.title}</h1>
        <p class="meta">
          {fork ? <>Fork by <Byline author={card.author} />{card.domain && `, ${card.domain}`}</> : <>From <a href={`/p/${card.passage!.slug}`}>{card.passage!.title}</a>, by <Byline author={card.author} /></>} · <StampMark stamp={card.stamp} isSeed={card.isSeed} />
        </p>
        {fork?.parent && (
          <p class="lineage">
            {{ FORKS_INTO: 'Branches off', CONTRADICTS: 'Contradicts', REFERENCES: 'Refers to' }[fork.parent.type]} <a href={`/j/${fork.parent.id}`}>{fork.parent.title}</a>
          </p>
        )}
        <Prose md={card.body} citations={p.citations.length} prefix={id} />
        {fork && (
          <>
            <h2>What was decided</h2>
            <Prose md={fork.decision} citations={p.citations.length} prefix={id} />
            <h2>What happened</h2>
            <Prose md={fork.outcome} citations={p.citations.length} prefix={id} />
          </>
        )}
        {choices.length > 0 && (
          <>
            <h2 class="ask">{fork ? 'And then?' : ask(card.stamp)}</h2>
            {chosen ? (
              <>
                <Splits choices={choices} chosen={p.picked === chosen.id ? chosen.id : undefined} first={p.picked ?? undefined} split={p.split} showRecord={card.stamp === 'DOCUMENTED'} />
                <section class="outcome" tabindex={-1} data-focus aria-label="What happened next">
                  <p class="meta">After ‘{chosen.label}’</p>
                  <Prose md={chosen.outcome} citations={p.citations.length} prefix={id} />
                </section>
                {choices.length > 1 && (
                  <p class="meta">
                    The other outcomes: {choices.map((c, i) => c !== chosen && <a href={`/j/${card.id}/o/${i + 1}`} data-swap>{`choice ${i + 1}`}</a>).filter(Boolean).flatMap((x, i) => (i ? [', ', x] : [x]))}
                  </p>
                )}
              </>
            ) : (
              <ChoiceForm action={`/j/${card.id}/choose`} choices={choices} hidden={{}} />
            )}
          </>
        )}
        {!fork && (
          <div class="onward"><a class="button" href={`/p/${card.passage!.slug}`}>Read the whole Passage</a></div>
        )}
        <Provenance stamp={card.stamp} disclosure={card.aiDisclosure} isSeed={card.isSeed} />
        <Sources citations={p.citations} prefix={id} only={fork ? undefined : citationMarks([card.body, chosen?.outcome ?? ''].join(' '))} />
        {(chosen || fork || !choices.length) && <Connections id={card.id} links={p.links} choiceNumber={p.chosen ?? undefined} leads />}
        {!(chosen || fork || !choices.length) && p.links.length > 0 && (
          <details class="early">
            <summary>{plural(p.links.length, 'connection')} to other entries</summary>
            <p class="hint">Some of these may give away what happened here.</p>
            <Connections id={card.id} links={p.links} leads />
          </details>
        )}
        {p.share && <CopyText text={p.share} />}
        <AiTool ai={p.ai} feature="crosslinks" fields={{ junction: card.id }} signedIn={p.signedIn} />
        <div class="meta">
          <SaveButton type="junction" id={card.id} saved={p.saved} />
          {p.mine && fork && <> · <a href={`/studio/fork/${card.id}`}>Edit or export</a></>} · <a href={`/report?type=junction&id=${card.id}`}>Report</a>
        </div>
      </article>
      <aside></aside>
    </div>
  );
};

export const HomeView = (p: {
  now: number;
  today: PassageRecord | null;
  summary: PassageSummary | null;
  walk: Replay | null;
  others: PassageSummary[];
  shelf: ShelfItem[];
  forks: Card[];
  firstTime: boolean;
}) => {
  const { today, walk, summary } = p;
  const opening = walk?.current;
  return (
    <>
      {today && summary && walk ? (
        <div class="leaf">
          <div class={`vein ${stampClass(today.doc.stamp)}`}>
            <p>{formatDay(p.now)}</p>
            <p>From <a href={`/p/${today.slug}`}>{today.doc.title}</a>, {minutes(summary)} minutes to the end.</p>
            {p.firstTime && <p class="hint">Read, then choose. You will see what happened and how other first-time readers split. No account needed.</p>}
          </div>
          <article>
            {opening ? (
              <>
                <h1>{opening.title}</h1>
                <Prose md={opening.body} citations={today.doc.citations.length} />
                <h2 class="ask">{ask(today.doc.stamp)}</h2>
                <ChoiceForm action={`/p/${today.slug}/choose`} choices={opening.choices} vars={today.doc.state} state={walk.state} hidden={{ step: String(walk.steps.length + 1) }} />
              </>
            ) : (
              <>
                <h1>{today.doc.title}</h1>
                <p class="standfirst">You have finished today’s Passage.</p>
                <div class="onward"><a class="button primary" href={`/p/${today.slug}/end`}>See your path</a></div>
              </>
            )}
          </article>
          <aside>
            <StateList vars={today.doc.state} state={walk.state} />
            <StampMark stamp={today.doc.stamp} isSeed={today.isSeed} />
          </aside>
        </div>
      ) : (
        <article class="column"><h1>Nothing is published yet</h1><p>Load the seed content, or write the first Passage in the <a href="/studio">Studio</a>.</p></article>
      )}
      <div class="broadsheet">
        <section class="span">
          <h2>Other Passages</h2>
          <ul class="entries cols">{p.others.map((s) => <PassageRow p={s} />)}</ul>
        </section>
        {p.shelf.length > 0 && (
          <section>
            <h2>Closest calls</h2>
            <ul class="plain">
              {p.shelf.map((s) => (
                <li><a href={`/j/${s.id}`}>{s.title}</a><span class="meta">The leading choice took {shareOf(s)}</span></li>
              ))}
            </ul>
          </section>
        )}
        {p.forks.length > 0 && (
          <section>
            <h2>New Forks</h2>
            <ul class="plain">
              {p.forks.map((f) => <li><a href={`/j/${f.id}`}>{f.title}</a><span class="meta">{stampText(f)}, {f.domain}</span></li>)}
            </ul>
          </section>
        )}
        <p class="end">That is all for today. <a href="/explore">Explore</a> has the rest when you want it.</p>
      </div>
    </>
  );
};
