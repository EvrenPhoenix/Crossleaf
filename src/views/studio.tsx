import { AiTool } from './ai';
import type { Child } from 'hono/jsx';
import type { AiCapability } from '../ai/service';
import { LIMITS, PILLARS } from '../config';
import type { PassageRecord } from '../db/passages';
import { DISCLOSURE_LABEL, STAMP_LABEL } from '../lib/labels';
import { forkParts, isAutoTitle } from '../lib/naming';
import { type Disclosure, DISCLOSURES, type ForkDoc, type PassageDoc, STAMPS } from '../lib/schema';
import { excerpt, formatDate } from '../lib/text';
import type { Issue } from '../lib/validator';
import { Field, Notice, Panel, Prose, Select, STAMP_INFO } from './parts';

const STATUS: Record<string, string> = {
  draft: 'Draft',
  pending: 'Waiting for review',
  published: 'Published',
  returned: 'Sent back with a note',
  hidden: 'Hidden by a moderator',
};

export interface Work {
  href: string;
  title: string;
  kind: 'Passage' | 'Fork';
  status: string;
  updatedAt: number;
}

/** The two things a person can write, and what each one asks of them. */
const MODES = {
  passage: { href: '/studio', name: 'Write a Passage', about: 'Write a short story in a few steps. Each step ends with a choice, until the story is over.' },
  fork: { href: '/studio/fork', name: 'Add a quick Fork', about: 'Did it go differently for you? Add your own version to a story on this site. It takes about three minutes.' },
} as const;
type Mode = keyof typeof MODES;

const ModeSwitch = ({ mode }: { mode: Mode }) => (
  <>
    <nav class="modes" aria-label="What to write">
      {(Object.keys(MODES) as Mode[]).map((m) => <a href={MODES[m].href} aria-current={m === mode ? 'page' : undefined}>{MODES[m].name}</a>)}
    </nav>
    <p class="hint about">{MODES[mode].about}</p>
  </>
);

/** Work already begun, folded away so that it never competes with the page being written. */
const YourWork = ({ work }: { work: Work[] }) =>
  work.length ? (
    <details class="fold your-work">
      <summary>Continue a draft ({work.length})</summary>
      <ul class="lines">
        {work.map((w) => <li><a href={w.href}>{w.title || 'Untitled'}</a><span class="meta">{w.kind}. {STATUS[w.status]}, {formatDate(w.updatedAt)}</span></li>)}
      </ul>
    </details>
  ) : null;

/** For visitors who are not signed in: what they could write, and the one thing to press. */
export const StudioDoor = ({ mode }: { mode: Mode }) => (
  <div class="studio">
    <h1>Write your own</h1>
    <ModeSwitch mode={mode} />
    <div class="door">
      <p class="row">
        <a class="btn primary" href={`/register?next=${encodeURIComponent(MODES[mode].href)}`}>Create an account</a>
        <a class="quiet" href={`/sign-in?next=${encodeURIComponent(MODES[mode].href)}`}>Sign in</a>
      </p>
      <p class="hint">You only need a username. We do not ask for an email address or a password.</p>
    </div>
  </div>
);

const SUMMARY_TARGET: Record<string, string> = { body: 'f-body', length: 'f-body', 'citation-missing': 'f-body', parent: 'pick', 'no-sources': 'add-sources', 'source-title': 'add-sources', choice: 'more-options', shape: 'add-sources' };
export const IssueList = ({ issues, linked }: { issues: Issue[]; linked?: boolean }) => {
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const item = (i: Issue) => <li>{linked && SUMMARY_TARGET[i.code] ? <a href={`#${SUMMARY_TARGET[i.code]}`}>{i.message}</a> : i.message}</li>;
  return (
    <>
      {errors.length > 0 && <div class="problems" role="alert"><p>{linked ? 'Before you can publish' : 'Still to fix'}</p><ul>{errors.map(item)}</ul></div>}
      {warnings.length > 0 && <div class="advice"><p>Worth checking</p><ul>{warnings.map(item)}</ul></div>}
    </>
  );
};

const RELATION = [
  ['FORKS_INTO', 'It started the same way, but went differently'],
  ['CONTRADICTS', 'It shows the opposite result'],
  ['REFERENCES', 'The setting is different, but the decision is the same'],
] as [string, string][];

const ReviewNote = (p: { status: string; note: string }) =>
  p.note && p.status !== 'published' ? <p class="notice"><strong>A note from our reviewer:</strong> {p.note}</p> : null;

const Keep = ({ base }: { base: string }) => (
  <details class="fold keep">
    <summary>Export or delete</summary>
    <p class="row">
      <a class="quiet" href={`${base}/export.md`} download>Export as Markdown</a>
      <a class="quiet" href={`${base}/export.json`} download>Export as JSON</a>
    </p>
    <form method="post" action={`${base}/delete`}>
      <p class="hint">This deletes it for ever, with any links to it.</p>
      <button class="btn danger">Delete permanently</button>
    </form>
  </details>
);

/** What an author sees once a piece has left their desk. */
const Resting = (p: { status: string; note: string; title: string; base: string; read: string; children?: Child }) => (
  <div class="studio">
    <p class="meta">{STATUS[p.status]}</p>
    <h1>{p.title || 'Untitled'}</h1>
    {p.status === 'pending' && <Notice>Sent. A person reads every story before it goes live. We will put the answer in your <a href="/library">Library</a>.</Notice>}
    <ReviewNote status={p.status} note={p.note} />
    <p class="row">
      <a class="btn" href={p.read}>{p.status === 'published' ? 'Read it' : 'Preview'}</a>
    </p>
    {p.children}
    {p.status !== 'hidden' && (
      <form method="post" action={`${p.base}/withdraw`} class="withdraw">
        <p class="hint">{p.status === 'published' ? 'To change it, take it down first. You will keep its readers’ choices and its Forks.' : 'To change it, take it back first.'}</p>
        <button class="btn">{p.status === 'published' ? 'Take it down to edit' : 'Take it back to edit'}</button>
      </form>
    )}
    <Keep base={p.base} />
  </div>
);

/** Something a Fork can branch from. */
export interface Target {
  id: string;
  title: string;
  from: string;
  text: string;
  /** The other steps of the same story, for someone who wants to join it later on. */
  steps?: [string, string][];
}
/**
 * The first of the three questions. Plain links and a search form, so it works without scripts. With them, client/app.ts
 * swaps this section in place, and nothing already typed below is lost.
 */
const Pick = (p: { parent: Target | null; choice: { number: number; label: string } | null; q: string; targets: Target[]; fixed: boolean }) => {
  const pickStep = !p.fixed && !p.choice && (p.parent?.steps?.length ?? 0) > 1;
  return (
    <section class="pick" id="pick" data-pick tabindex={-1} aria-labelledby="pick-title">
      <h2 id="pick-title">Which story do you want to add to?</h2>
      {p.parent ? (
        <div class="picked">
          {!pickStep && <input type="hidden" name="from" value={p.parent.id} form="fork" />}
          <input type="hidden" name="choice" value={p.choice ? String(p.choice.number) : ''} form="fork" />
          <p><strong>{p.parent.from}</strong>{!pickStep && <span class="meta">{p.parent.title}</span>}</p>
          {pickStep && (
            <label class="which">Which step?
              <select name="from" form="fork">{p.parent.steps!.map(([id, name]) => <option value={id} selected={id === p.parent!.id}>{name}</option>)}</select>
            </label>
          )}
          {!pickStep && <p class="hint">{excerpt(p.parent.text, 160)}</p>}
          {p.choice && <p class="hint">After the choice ‘{p.choice.label}’</p>}
          {!p.fixed && <a class="quiet" href="/studio/fork" data-to>Choose another</a>}
        </div>
      ) : (
        <>
          <form method="get" action="/studio/fork" role="search" class="search-line">
            <input type="search" name="q" value={p.q} maxlength={200} aria-label="Find a story" placeholder="Search by title, place or subject" autocomplete="off" />
            <button class="btn">Find</button>
          </form>
          {p.targets.length ? (
            <ul class="targets" aria-label={p.q ? 'Stories found' : 'Stories you could start with'}>
              {p.targets.map((t) => <li><a href={`/studio/fork?from=${t.id}`} data-to><span>{t.from}</span> <span class="meta">{t.title}</span></a></li>)}
            </ul>
          ) : (
            <p class="hint">Nothing found for ‘{p.q}’. Try a single word.</p>
          )}
        </>
      )}
    </section>
  );
};

export const ForkForm = (p: {
  parent: Target | null;
  choice: { number: number; label: string } | null;
  q: string;
  targets: Target[];
  doc: ForkDoc;
  id: string | null;
  status: string;
  reviewNote: string;
  aiFloor: Disclosure | null;
  issues: Issue[];
  notice?: string;
  ai: AiCapability;
  work: Work[];
}) => {
  const { doc, id } = p;
  const base = `/studio/fork/${id}`;
  if (p.status !== 'draft' && p.status !== 'returned') {
    return (
      <Resting status={p.status} note={p.reviewNote} title={doc.title} base={base} read={`/j/${id}`}>
        <div class="resting">{forkParts(doc).map((x) => <>{x.heading && <h2>{x.heading}</h2>}<Prose md={x.text} citations={doc.citations.length} /></>)}</div>
      </Resting>
    );
  }
  // Older Forks kept the decision and the result apart. They are joined here, so nothing is lost when one is edited.
  const old = doc.decision.trim() !== '';
  const account = old ? forkParts(doc).map((x) => x.text.trim()).join('\n\n') : doc.body;
  const cites = [0, 1, 2].map((i) => doc.citations[i] ?? { title: '', publisher: '', url: '', date: '' });
  const follow = [0, 1].map((i) => doc.choices[i] ?? { id: '', label: '', outcome: '' });
  const floor = DISCLOSURES.filter((d) => !p.aiFloor || (p.aiFloor === 'translated with AI' ? d === p.aiFloor : d !== 'human-written'));
  const advice = p.issues.filter((i) => i.level === 'warning');
  const errors = p.issues.filter((i) => i.level === 'error');
  return (
    <div class="studio">
      <h1 class="sr">{id ? 'Your Fork' : 'Add a quick Fork'}</h1>
      {id ? <p class="back"><a href="/studio/fork">Back to Create</a></p> : <><ModeSwitch mode="fork" /><YourWork work={p.work} /></>}
      <ReviewNote status={p.status} note={p.reviewNote} />
      {p.notice && !errors.length && <Notice>{p.notice}</Notice>}
      {errors.length > 0 && <IssueList issues={errors} linked />}
      <Pick parent={p.parent} choice={p.choice} q={p.q} targets={p.targets} fixed={!!id} />
      <form method="post" action={id ? base : '/studio/fork'} id="fork">
        <Field label="What happened in your case?" name="body" value={account} rows={7} maxlength={4000} count hint="A few sentences are enough. Do not use real names." />
        <p class="hint" data-total data-min={LIMITS.forkWords.min} data-max={LIMITS.forkWords.max}></p>
        <Field label="What advice would you give someone facing the same choice?" optional name="outcome" value={old ? '' : doc.outcome} rows={3} maxlength={1600} />
        <div class="panels">
          <Panel title="Add sources" id="add-sources" note={doc.citations.length || 'Optional'} open={doc.citations.length > 0 || errors.some((i) => SUMMARY_TARGET[i.code] === 'add-sources')}>
            <p class="hint">Add anything readers can check for themselves. To mention a source in your text, write [^1], [^2] or [^3].</p>
            {cites.map((c, i) => (
              <fieldset class="field cite-row">
                <legend>Source {i + 1}</legend>
                <label>Title <input name={`cite-title-${i}`} value={c.title} maxlength={240} /></label>
                <label>Web address <input name={`cite-url-${i}`} value={c.url} type="url" pattern="https://.*" title="An address starting https://" placeholder="https://" maxlength={500} /></label>
                <label>Who published it <input name={`cite-publisher-${i}`} value={c.publisher} maxlength={120} /></label>
                <label>Date <input name={`cite-date-${i}`} value={c.date} maxlength={40} placeholder="8 September 1854" /></label>
              </fieldset>
            ))}
          </Panel>
          <Panel title="More options" id="more-options" note={STAMP_LABEL[doc.stamp]} open={errors.some((i) => i.code === 'choice')}>
            <fieldset class="field">
              <legend>Type of story</legend>
              {STAMPS.map((s) => (
                <label class="check"><input type="radio" name="stamp" value={s} checked={doc.stamp === s} /> <span><strong>{STAMP_LABEL[s]}.</strong> {STAMP_INFO[s].meaning}</span></label>
              ))}
            </fieldset>
            <Field label="Title" optional name="title" value={isAutoTitle(doc.title, doc.body) ? '' : doc.title} maxlength={120} hint="If you leave this empty, we use your first sentence." />
            <Select label="How is it linked to that story?" name="type" value={doc.type} options={RELATION} />
            <Field label="Job or topic" optional name="domain" value={doc.domain} maxlength={60} placeholder="District nursing" />
            <Select label="How it was written" name="disclosure" value={doc.aiDisclosure} options={floor.map((d) => [d, DISCLOSURE_LABEL[d]])} hint={p.aiFloor ? 'You used an AI tool on this draft, so the label has to say so.' : undefined} />
            <fieldset class="field">
              <legend>Add one more choice for readers</legend>
              <p class="hint">Did you face a second decision? Add both options, and say what happened after each.</p>
              {follow.map((c, i) => (
                <div class="next-choice">
                  <input type="hidden" name={`choice-id-${i}`} value={c.id} />
                  <label>Choice {i + 1} <input name={`choice-label-${i}`} value={c.label} maxlength={220} /></label>
                  <label>What happened after that <textarea name={`choice-outcome-${i}`} rows={2} maxlength={1600} data-grow>{c.outcome}</textarea></label>
                </div>
              ))}
            </fieldset>
            <Field label="Link to another story here" optional name="link" value={doc.links[0] ? `/j/${doc.links[0].to}` : ''} maxlength={300} placeholder="/j/…" hint={doc.links[0]?.title ? `Now linked to ‘${doc.links[0].title}’.` : 'Paste its address.'} />
          </Panel>
        </div>
      </form>
      {id && (
        <div class="panels after">
          <Panel title="Check draft" id="check" note={advice.length ? `${advice.length} to check` : undefined} open={advice.length > 0}>
            {advice.length ? <IssueList issues={advice} linked /> : <p>We found nothing to fix.</p>}
            <p class="hint">These AI tools ask questions about your saved draft. They never change your words.</p>
            <div class="panels">
              {['editor', 'privacy', 'citations'].map((f) => <AiTool ai={p.ai} feature={f} fields={{ fork: id }} signedIn />)}
              <AiTool ai={p.ai} feature="crosslinks" fields={{ junction: id }} signedIn />
            </div>
          </Panel>
        </div>
      )}
      {id && <Keep base={base} />}
      <div class="actions" role="group" aria-label="Actions">
        <p class="meta">{id ? 'Saved as a draft' : 'A person reads every Fork before it goes live.'}</p>
        <button class="quiet" form="fork" name="intent" value="save">Save draft</button>
        <button class="btn" form="fork" name="intent" value="preview">Preview</button>
        <button class="btn primary" form="fork" name="intent" value="submit">Publish</button>
      </div>
    </div>
  );
};

/** The writing page itself is drawn in the browser. This provides its data, its frame and the parts that need no script. */
export const ComposerView = (p: { passage: PassageRecord | null; doc: PassageDoc; ai: AiCapability; work: Work[] }) => {
  const { passage, doc } = p;
  if (passage && passage.status !== 'draft' && passage.status !== 'returned') {
    return <Resting status={passage.status} note={passage.reviewNote} title={doc.title} base={`/studio/passage/${passage.id}`} read={`/p/${passage.slug}`} />;
  }
  const data = { id: passage?.id ?? null, slug: passage?.slug ?? null, aiFloor: passage?.aiFloor ?? null, doc, pillars: PILLARS, ai: { enabled: p.ai.enabled } };
  return (
    <div class="studio">
      <h1 class="sr">{passage ? doc.title || 'Untitled Passage' : 'Write a Passage'}</h1>
      {passage ? <p class="back"><a href="/studio">Back to Create</a></p> : <><ModeSwitch mode="passage" /><YourWork work={p.work} /></>}
      {passage && <ReviewNote status={passage.status} note={passage.reviewNote} />}
      <noscript><p class="notice">You need JavaScript to write a Passage. You can write a <a href="/studio/fork">quick Fork</a> without it.</p></noscript>
      <div id="composer" class="composer" data-composer></div>
      {/* The composer moves these into ‘Check draft’. */}
      <div id="notes-tools" class="panels" hidden>
        {['editor', 'consistency', 'privacy', 'citations'].map((f) => <AiTool ai={p.ai} feature={f} fields={{ passage: passage?.id ?? '' }} signedIn />)}
      </div>
      <script type="application/json" id="composer-data" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
    </div>
  );
};
