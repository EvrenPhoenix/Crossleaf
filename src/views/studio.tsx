import { AiTool } from './ai';
import type { AiCapability } from '../ai/service';
import { LIMITS, PILLARS } from '../config';
import type { Card } from '../db/junctions';
import type { PassageRecord, PassageSummary } from '../db/passages';
import type { User } from '../db/users';
import { DISCLOSURES, type Disclosure, type ForkDoc, STAMPS } from '../lib/schema';
import { excerpt, formatDate } from '../lib/text';
import type { Issue } from '../lib/validator';
import { Art, Field, Notice, Panel, Prose, STAMP_INFO } from './parts';

const STATUS: Record<string, string> = {
  draft: 'Draft',
  pending: 'Waiting for review',
  published: 'Published',
  returned: 'Returned with a note',
  hidden: 'Hidden by a moderator',
};

export const StudioView = (p: { user: User | null; passages: PassageSummary[]; forks: Card[] }) => (
  <div class="shell page">
    <div class="page-head"><h1>Create</h1><Art scene="desk" /></div>
    {p.user && (p.passages.length > 0 || p.forks.length > 0) && (
      <section>
        <h2>Your work</h2>
        <ul class="lines">
          {p.passages.map((x) => <li><a href={`/studio/passage/${x.id}`}>{x.title}</a><span class="meta">Passage. {STATUS[x.status]}, {formatDate(x.updatedAt)}</span></li>)}
          {p.forks.map((x) => <li><a href={`/studio/fork/${x.id}`}>{x.title || 'Untitled Fork'}</a><span class="meta">Fork. {STATUS[x.status]}, {formatDate(x.updatedAt)}</span></li>)}
        </ul>
      </section>
    )}
    <div class="start">
      <section>
        <h2>Write a Passage</h2>
        <p>A complete walk through one turning point, in {LIMITS.junctions.min} to {LIMITS.junctions.max} Junctions of {LIMITS.junctionWords.min} to {LIMITS.junctionWords.max} words each.</p>
        {p.user ? (
          <form method="post" action="/studio/passage">
            <Field label="Working title" name="title" required maxlength={120} />
            <button class="btn primary">Start writing</button>
          </form>
        ) : (
          <p class="row"><a class="btn primary" href="/register?next=/studio">Create an account</a> <a class="quiet" href="/sign-in?next=/studio">Sign in</a></p>
        )}
      </section>
      <section>
        <h2>Write a Fork</h2>
        <p>Your own case, attached to somebody else’s Junction where the stories part. About ten minutes and {LIMITS.forkWords.min} to {LIMITS.forkWords.max} words. Open any Junction, make a choice, then press ‘Offer a different path’.</p>
        <p><a class="btn" href="/explore">Find a Junction</a></p>
      </section>
    </div>
  </div>
);

export const IssueList = ({ issues }: { issues: Issue[] }) => {
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  return (
    <>
      {errors.length > 0 && <div class="problems" role="alert"><p>Before this can be submitted:</p><ul>{errors.map((i) => <li>{i.message}</li>)}</ul></div>}
      {warnings.length > 0 && <div class="advice"><p>Worth a look:</p><ul>{warnings.map((i) => <li>{i.message}</li>)}</ul></div>}
    </>
  );
};

const FORK_TYPE_TEXT = {
  FORKS_INTO: ['Forks into', 'Same situation, and mine went another way.'],
  CONTRADICTS: ['Contradicts', 'My case argues against this outcome.'],
  REFERENCES: ['References', 'A different field, but the same decision.'],
} as const;

const ReviewNote = (p: { status: string; note: string }) =>
  p.note && p.status !== 'published' ? <p class="notice"><strong>From the reviewer:</strong> {p.note}</p> : null;

/** Both formats behind one button, so the toolbar stays the same length everywhere. */
const Export = ({ base }: { base: string }) => (
  <details class="drop" data-menu>
    <summary class="btn">Export</summary>
    <div>
      <a href={`${base}/export.md`} download>As Markdown</a>
      <a href={`${base}/export.json`} download>As JSON</a>
    </div>
  </details>
);

export const ForkForm = (p: {
  parent: { id: string; title: string; body: string } | null;
  choiceNumber: number | null;
  doc: ForkDoc;
  id: string | null;
  status: string;
  reviewNote: string;
  aiFloor: Disclosure | null;
  issues: Issue[];
  notice?: string;
  ai: AiCapability;
}) => {
  const { doc } = p;
  const editable = p.status === 'draft' || p.status === 'returned';
  const cites = [0, 1, 2].map((i) => doc.citations[i] ?? { title: '', publisher: '', url: '', date: '' });
  const follow = [0, 1].map((i) => doc.choices[i] ?? { id: '', label: '', outcome: '' });
  const floor = DISCLOSURES.filter((d) => !p.aiFloor || (p.aiFloor === 'translated with AI' ? d === p.aiFloor : d !== 'human-written'));
  const words = (
    <p class="hint" data-total data-min={LIMITS.forkWords.min} data-max={LIMITS.forkWords.max}>Aim for {LIMITS.forkWords.min} to {LIMITS.forkWords.max} words across the three boxes.</p>
  );
  return (
    <div class="shell">
      <div class="toolbar" role="group" aria-label="Actions">
        <p class="what"><strong>{p.id ? 'Your Fork' : 'A new Fork'}</strong><span class="meta">{p.id ? STATUS[p.status] : 'Not saved yet'}</span></p>
        {editable && <button class="btn" form="fork" name="intent" value="save">Save draft</button>}
        {p.id && <a class="btn" href={`/j/${p.id}`}>{p.status === 'published' ? 'Read it' : 'Preview'}</a>}
        {p.id && <Export base={`/studio/fork/${p.id}`} />}
        {editable && <button class="btn primary" form="fork" name="intent" value="submit">Submit for review</button>}
      </div>
      <div class="desk fork">
      <div class="desk-main read">
        <h1>{p.id ? doc.title || 'Untitled Fork' : 'Offer a different path'}</h1>
        {p.parent && (
          <details class="fold">
            <summary>Branching from ‘{p.parent.title}’</summary>
            <p>{excerpt(p.parent.body, 280)} <a href={`/j/${p.parent.id}`}>Read it in full</a></p>
          </details>
        )}
        {p.id && <ReviewNote status={p.status} note={p.reviewNote} />}
        {p.notice && <Notice>{p.notice}</Notice>}
        {editable ? (
          <form method="post" action={p.id ? `/studio/fork/${p.id}` : '/studio/fork'} id="fork">
            <input type="hidden" name="from" value={p.parent?.id ?? ''} />
            <input type="hidden" name="choice" value={p.choiceNumber ? String(p.choiceNumber) : ''} />
            <fieldset class="field">
              <legend>How does it join?</legend>
              {Object.entries(FORK_TYPE_TEXT).map(([value, [label, text]]) => (
                <label class="check"><input type="radio" name="type" value={value} checked={doc.type === value} /> <span><strong>{label}.</strong> {text}</span></label>
              ))}
            </fieldset>
            <Field label="Headline" name="title" value={doc.title} maxlength={120} hint="What was different, in a line." />
            <Field label="What was different" name="body" value={doc.body} rows={5} maxlength={2400} count />
            <Field label="What was decided" name="decision" value={doc.decision} rows={3} maxlength={1200} count />
            <Field label="What happened" name="outcome" value={doc.outcome} rows={4} maxlength={1600} count />
            {words}

            <fieldset class="field">
              <legend>Stamp</legend>
              {STAMPS.map((s) => (
                <label class="check"><input type="radio" name="stamp" value={s} checked={doc.stamp === s} /> <span><strong>{s}.</strong> {STAMP_INFO[s].meaning}</span></label>
              ))}
              <p class="hint">For a LIVED REPORT, leave out real names, employers and places small enough to point to someone.</p>
            </fieldset>
            <Field label="Field or trade" name="domain" value={doc.domain} maxlength={60} placeholder="District nursing" />
            <div class="field">
              <label for="f-disclosure">AI disclosure</label>
              <select id="f-disclosure" name="disclosure">{floor.map((d) => <option selected={d === doc.aiDisclosure}>{d}</option>)}</select>
              {p.aiFloor && <p class="hint">An AI tool has worked on this draft, so the disclosure starts at ‘{p.aiFloor}’.</p>}
            </div>
            <div class="panels">
            <Panel title="Sources" note={doc.citations.length || 'Optional'} open={doc.citations.length > 0}>
              <p class="hint">Needed for DOCUMENTED. Refer to them in the text as [^1], [^2] and [^3].</p>
              {cites.map((c, i) => (
                <fieldset class="field cite-row">
                  <legend>Source {i + 1}</legend>
                  <label>Title <input name={`cite-title-${i}`} value={c.title} maxlength={240} /></label>
                  <label>Publisher <input name={`cite-publisher-${i}`} value={c.publisher} maxlength={120} /></label>
                  <label>Address <input name={`cite-url-${i}`} value={c.url} type="url" pattern="https://.*" title="An address starting https://" placeholder="https://" maxlength={500} /></label>
                  <label>Date <input name={`cite-date-${i}`} value={c.date} maxlength={40} placeholder="8 September 1854" /></label>
                </fieldset>
              ))}
            </Panel>
            <Panel title="Follow-up choices" note={doc.choices.length || 'Optional'} open={doc.choices.length > 0}>
              <p class="hint">If your case turned on a second decision, give readers both options and what came of each.</p>
              {follow.map((c, i) => (
                <fieldset class="field">
                  <legend>Choice {i + 1}</legend>
                  <input type="hidden" name={`choice-id-${i}`} value={c.id} />
                  <label>Wording <input name={`choice-label-${i}`} value={c.label} maxlength={220} /></label>
                  <label>Outcome <textarea name={`choice-outcome-${i}`} rows={3} maxlength={1600} data-grow>{c.outcome}</textarea></label>
                </fieldset>
              ))}
            </Panel>
            <Panel title="Link to another Junction" note={doc.links.length || 'Optional'} open={doc.links.length > 0}>
              <label>Its address on this site <input name="link" value={doc.links[0] ? `/j/${doc.links[0].to}` : ''} maxlength={300} placeholder="/j/…" /></label>
              {doc.links[0]?.title && <p class="hint">Now linked to ‘{doc.links[0].title}’.</p>}
            </Panel>
            </div>
          </form>
        ) : (
          <>
            <Prose md={doc.body} citations={doc.citations.length} />
            <Prose md={doc.decision} citations={doc.citations.length} />
            <Prose md={doc.outcome} citations={doc.citations.length} />
            {p.status !== 'hidden' && (
              <form method="post" action={`/studio/fork/${p.id}/withdraw`}>
                <p>{p.status === 'published' ? 'To change it, take it down first. It goes back to review when you submit it again.' : 'To change it, take it out of the queue first.'}</p>
                <button class="btn">{p.status === 'published' ? 'Take it down to edit' : 'Withdraw to edit'}</button>
              </form>
            )}
          </>
        )}
        {p.id && <Delete base={`/studio/fork/${p.id}`} />}
      </div>
      <aside class="notes" aria-labelledby="notes-title">
        <h2 id="notes-title">Notes</h2>
        {p.issues.length ? <IssueList issues={p.issues} /> : <p class="hint">{p.id ? 'Nothing needs fixing.' : 'Save a draft and anything that needs attention will be listed here.'}</p>}
        {p.id && (
          <>
            <p class="hint">The AI tools read your saved draft. They ask questions and never rewrite your words.</p>
            <div class="panels">
              {['editor', 'privacy', 'citations'].map((f) => <AiTool ai={p.ai} feature={f} fields={{ fork: p.id! }} signedIn />)}
              <AiTool ai={p.ai} feature="crosslinks" fields={{ junction: p.id }} signedIn />
            </div>
          </>
        )}
      </aside>
      </div>
    </div>
  );
};

const Delete = ({ base }: { base: string }) => (
  <details class="fold danger-zone">
    <summary>Delete this entry</summary>
    <p>This removes it for good, along with its place in other people’s links.</p>
    <form method="post" action={`${base}/delete`}><button class="btn danger">Delete permanently</button></form>
  </details>
);

/** The composer itself is drawn in the browser. This provides its data, its frame and the parts that need no script. */
export const ComposerView = (p: { passage: PassageRecord; ai: AiCapability }) => {
  const { passage } = p;
  const data = {
    id: passage.id,
    slug: passage.slug,
    status: passage.status,
    aiFloor: passage.aiFloor,
    doc: passage.doc,
    pillars: PILLARS,
    ai: p.ai,
  };
  const editable = passage.status === 'draft' || passage.status === 'returned';
  const base = `/studio/passage/${passage.id}`;
  if (!editable) {
    return (
      <div class="shell">
        <div class="toolbar" role="group" aria-label="Actions">
          <p class="what"><strong>{passage.doc.title}</strong><span class="meta">{STATUS[passage.status]}</span></p>
          <a class="btn" href={`/p/${passage.slug}`}>{passage.status === 'published' ? 'Read it' : 'Preview'}</a>
          <Export base={base} />
        </div>
        <div class="desk-main">
          <h1>{passage.doc.title}</h1>
          <ReviewNote status={passage.status} note={passage.reviewNote} />
          <p class="standfirst">{passage.status === 'hidden' ? 'A moderator has hidden this Passage.' : passage.status === 'published' ? 'To change it, take it down first. Forks and choices already made stay attached.' : 'To change it, take it out of the queue first.'}</p>
          {passage.status !== 'hidden' && (
            <form method="post" action={`${base}/withdraw`}>
              <button class="btn">{passage.status === 'published' ? 'Take it down to edit' : 'Withdraw to edit'}</button>
            </form>
          )}
          <Delete base={base} />
        </div>
      </div>
    );
  }
  return (
    <div class="shell composer-page">
      <ReviewNote status={passage.status} note={passage.reviewNote} />
      <div id="composer" data-composer>
        <h1>{passage.doc.title}</h1>
        <noscript><p class="notice">The Passage composer needs JavaScript. Forks can be written without it.</p></noscript>
      </div>
      {/* The composer moves these into its Notes. */}
      <div id="notes-tools" class="panels">
        {['editor', 'consistency', 'privacy', 'citations'].map((f) => <AiTool ai={p.ai} feature={f} fields={{ passage: passage.id }} signedIn />)}
      </div>
      <script type="application/json" id="composer-data" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
      <Delete base={base} />
    </div>
  );
};
