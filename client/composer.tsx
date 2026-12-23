/** @jsxImportSource preact */
// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/**
 * The page for writing a story. It reads from top to bottom like the story itself: what happens, what a person could do,
 * and how it ends. Steps join themselves up (src/lib/draft.ts), and everything a story can do without waits under
 * ‘Options’ or until ‘Publish’. It saves as you type, in the browser for visitors and on the site for everyone else.
 */
import { type ComponentChildren, render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { LIMITS } from '../src/config';
import { append, branch, follow, isEnding, newChoice, newEnding, newStep } from '../src/lib/draft';
import { DISCLOSURE_LABEL, type Lean, LEANS } from '../src/lib/labels';
import { isAutoTitle, summaryOf } from '../src/lib/naming';
import type { Choice, Citation, Condition, Disclosure, Effect, JunctionDoc, Link, PassageDoc, Stamp, StateVar } from '../src/lib/schema';
import { countWords } from '../src/lib/text';
import { type Issue, validatePassage } from '../src/lib/validator';
import { tokenHeader } from './token';

interface Data {
  id: string | null;
  slug: string | null;
  aiFloor: Disclosure | null;
  doc: PassageDoc;
  pillars: Record<string, string>;
  ai: { enabled: boolean };
  signedIn: boolean;
}
type Panel = 'limits' | 'sources' | 'help' | 'publish';
type Saved = { state: 'new' | 'saved' | 'saving' | 'waiting' | 'failed'; note?: string };

const DISCLOSURES = Object.keys(DISCLOSURE_LABEL) as Disclosure[];
const STAMPS: [Stamp, string, string][] = [
  ['SCENARIO', 'I made it up', 'Readers will see ‘Scenario’.'],
  ['LIVED REPORT', 'It happened to me', 'Readers will see ‘Lived Report’. Leave out real names.'],
  ['DOCUMENTED', 'It is on the public record', 'Readers will see ‘Documented’, with your sources.'],
];
/** What is only asked for when a story is about to be published, in the form that asks for it. */
const PAPERWORK = /^(standfirst|no-sources|source-)/;
const replaceAt = <T,>(list: T[], i: number, item: T) => list.map((x, n) => (n === i ? item : x));
const without = <T,>(list: T[], i: number) => list.filter((_, n) => n !== i);
const text = (e: Event) => (e.currentTarget as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
const announce = (words: string) => (document.getElementById('live')!.textContent = words);

/** A visitor's story, kept in this browser until they have an account to keep it in. */
const KEPT = 'crossleaf-story';
function kept(): PassageDoc | null {
  try {
    const doc = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as PassageDoc | null;
    return doc?.junctions?.length ? doc : null;
  } catch {
    return null;
  }
}
const forget = () => { try { localStorage.removeItem(KEPT); } catch { /* Nothing was kept. */ } };

/**
 * The first step in the list is always the one the story opens with. Names made from the text are left out while writing,
 * and a draft whose last choices lead nowhere yet is given an ending for them to lead to.
 */
function opened(doc: PassageDoc): PassageDoc {
  const first = doc.junctions.find((j) => j.id === doc.start);
  let steps = first ? [first, ...doc.junctions.filter((j) => j !== first)] : doc.junctions.length ? doc.junctions : [newStep()];
  const loose = steps.at(-1)!.choices.some((c) => !c.ending && !c.next) || (steps.length === 1 && !isEnding(steps[0]));
  if (loose && steps.length < LIMITS.junctions.max) steps = [...steps, newEnding()];
  steps = follow(steps, steps);
  return { ...doc, start: steps[0]!.id, junctions: steps.map((j) => (isAutoTitle(j.title, j.body) ? { ...j, title: '' } : j)) };
}
const links = (doc: PassageDoc) => JSON.stringify(doc.junctions.map((j) => [j.id, j.choices.map((c) => c.next)]));

function Composer({ data }: { data: Data }) {
  const { signedIn } = data;
  const [local] = useState(() => (data.id ? null : kept()));
  const [doc, setDoc] = useState(() => opened(local ?? data.doc));
  const [at, setAt] = useState(doc.junctions[0]!.id);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [saved, setSaved] = useState<Saved>({ state: data.id || local ? 'saved' : 'new' });
  const [floor, setFloor] = useState(data.aiFloor);
  const [answer, setAnswer] = useState('');
  const [entry, setEntry] = useState({ id: data.id, slug: data.slug });
  const latest = useRef(doc);
  const stored = useRef(JSON.stringify(doc));
  const known = useRef(entry);
  const timer = useRef<number>(undefined);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const tools = useRef<HTMLDivElement>(null);
  const issues = useMemo(() => validatePassage(doc), [doc]);

  const save = async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (!signedIn) {
      try {
        localStorage.setItem(KEPT, JSON.stringify(latest.current));
        stored.current = JSON.stringify(latest.current);
        setSaved({ state: 'saved' });
        return true;
      } catch {
        setSaved({ state: 'failed', note: 'This browser cannot keep your story' });
        return false;
      }
    }
    if (inFlight.current) await inFlight.current;
    const body = JSON.stringify(latest.current);
    if (body === stored.current) return true;
    setSaved({ state: 'saving' });
    inFlight.current = (async () => {
      try {
        const { id } = known.current;
        const res = await fetch(id ? `/api/passages/${id}` : '/api/passages', { method: id ? 'PUT' : 'POST', body, headers: { 'content-type': 'application/json', ...tokenHeader() } });
        const reply = (await res.json()) as { ok: boolean; message?: string; id?: string; slug?: string };
        if (!reply.ok) {
          setSaved({ state: 'failed', note: reply.message });
          return false;
        }
        if (reply.id && reply.slug) {
          known.current = { id: reply.id, slug: reply.slug };
          setEntry(known.current);
          for (const field of document.querySelectorAll<HTMLInputElement>('input[name=passage]')) field.value = reply.id;
          history.replaceState(null, '', `/create/passage/${reply.id}`);
          forget();
        }
        stored.current = body;
        setSaved({ state: JSON.stringify(latest.current) === body ? 'saved' : 'waiting' });
        return true;
      } catch {
        setSaved({ state: 'failed', note: 'We could not reach the site. Your work is still on this page.' });
        return false;
      } finally {
        inFlight.current = null;
      }
    })();
    return inFlight.current;
  };
  const change = (next: PassageDoc) => {
    latest.current = next;
    setDoc(next);
    setSaved((s) => (s.state === 'saving' ? s : { state: 'waiting' }));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(save, signedIn ? 1400 : 300);
  };
  const patch = (p: Partial<PassageDoc>) => change({ ...latest.current, ...p });

  useEffect(() => {
    const beforeAi = (e: Event) => (e as CustomEvent<Promise<unknown>[]>).detail.push(save());
    const disclosed = (e: Event) => {
      const least = (e as CustomEvent<Disclosure>).detail;
      setFloor((f) => (f === 'translated with AI' ? f : least));
      if (DISCLOSURES.indexOf(latest.current.aiDisclosure) < DISCLOSURES.indexOf(least)) patch({ aiDisclosure: least });
    };
    // The AI tools are drawn by the server, so they work here exactly as they do everywhere else.
    const drawn = document.getElementById('notes-tools');
    if (drawn) {
      drawn.hidden = false;
      tools.current?.append(drawn);
    }
    // A story begun before signing in moves to the account at once. So does an older draft that has just been joined up.
    if (signedIn && (local || (data.id && links(latest.current) !== links(data.doc)))) {
      stored.current = '';
      void save();
    }
    const leaving = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(latest.current) !== stored.current) e.preventDefault();
    };
    document.addEventListener('cl:before-ai', beforeAi);
    document.addEventListener('cl:disclosure', disclosed);
    addEventListener('beforeunload', leaving);
    return () => {
      document.removeEventListener('cl:before-ai', beforeAi);
      document.removeEventListener('cl:disclosure', disclosed);
      removeEventListener('beforeunload', leaving);
    };
  }, []);

  const steps = () => latest.current.junctions;
  const setSteps = (junctions: JunctionDoc[]) => patch({ junctions, start: junctions[0]!.id });
  /** For anything that changes which step comes after which. */
  const arrange = (junctions: JunctionDoc[]) => setSteps(follow(steps(), junctions));
  const setStep = (i: number, j: JunctionDoc) => arrange(replaceAt(steps(), i, j));
  const added = (j: JunctionDoc) => {
    announce(isEnding(j) ? 'Ending added' : `Step ${steps().findIndex((x) => x.id === j.id) + 1} added`);
    focusOn(`b-${j.id}`);
  };
  const addStep = () => {
    const j = newStep();
    arrange(append(steps(), j));
    added(j);
  };
  const addEnding = () => {
    const j = newEnding();
    arrange([...steps(), j]);
    added(j);
  };
  const branchOff = (from: string, choice: string) => {
    const j = newStep();
    setSteps(branch(steps(), from, choice, j));
    added(j);
  };
  const moveStep = (i: number, by: number) => {
    const list = [...steps()];
    list.splice(i + by, 0, ...list.splice(i, 1));
    arrange(list);
    focusOn(`b-${list[i + by]!.id}`);
  };

  /** Goes to the exact box that needs attention. */
  const fix = (i: Issue) => {
    if (i.code.startsWith('state') && !i.junctionId) return setPanel('limits');
    setPanel(null);
    if (i.code === 'junction-count' || i.code === 'no-ending') return focusOn(document.getElementById('add-ending') ? 'add-ending' : 'add-step');
    if (i.code === 'on-record') return focusOn(`r-${steps().find((j) => j.id === i.junctionId)!.choices[0]!.id}`);
    const first = i.code === 'no-choices' && latest.current.junctions.find((j) => j.id === i.junctionId)?.choices[0];
    if (first) return focusOn(`c-${first.id}`);
    focusOn(i.choiceId ? `${/dead-end|missing-target|self-loop/.test(i.code) ? 'l' : i.code === 'choice-outcome' ? 'o' : 'c'}-${i.choiceId}` : i.junctionId ? `b-${i.junctionId}` : 'c-title');
  };

  const errors = issues.filter((i) => i.level === 'error');
  const missing = errors.filter((i) => !PAPERWORK.test(i.code));
  const warnings = issues.filter((i) => i.level === 'warning');
  const openPublish = () => {
    setAnswer('');
    // The opening line makes a fair summary, and saves the author from a blank box.
    if (!latest.current.standfirst.trim()) patch({ standfirst: summaryOf(steps()[0]!.body) });
    setPanel('publish');
    void save();
  };
  const preview = async () => {
    if ((await save()) && known.current.slug) location.assign(`/p/${known.current.slug}`);
    else announce('Write something first, then preview it.');
  };
  const publish = async () => {
    const [first] = validatePassage(latest.current).filter((i) => i.level === 'error');
    if (first) return setAnswer(first.message);
    setAnswer('');
    if (!(await save())) return setAnswer('Your latest changes could not be saved. Please try again.');
    try {
      const res = await fetch(`/api/passages/${known.current.id}/submit`, { method: 'POST', headers: tokenHeader() });
      const reply = (await res.json()) as { ok: boolean; message?: string };
      if (reply.ok) location.assign(`/create/passage/${known.current.id}`);
      else setAnswer(reply.message ?? 'That did not work. Please try again.');
    } catch {
      setAnswer('That did not work. Please check your connection.');
    }
  };

  const index = Math.max(0, doc.junctions.findIndex((j) => j.id === at));
  const step = doc.junctions[index]!;
  const last = doc.junctions.length - 1;
  const ended = isEnding(doc.junctions[last]);
  const allowed = DISCLOSURES.filter((d) => DISCLOSURES.indexOf(d) >= (floor ? DISCLOSURES.indexOf(floor) : 0));
  const state = {
    new: signedIn ? 'It saves as you type' : 'No account needed to start',
    saved: signedIn ? 'Saved' : 'Kept on this device',
    saving: 'Saving…',
    waiting: signedIn ? 'Not saved yet' : 'Saving…',
    failed: saved.note ?? 'Not saved',
  }[saved.state];
  const which = (
    <label>Which step?
      <select value={step.id} onChange={(e) => setAt(text(e))}>{doc.junctions.map((j, i) => <option value={j.id}>{stepName(doc, i)}</option>)}</select>
    </label>
  );
  const add = (
    <li class="add" key="add">
      {doc.junctions.length < LIMITS.junctions.max && <button type="button" class="quiet" id="add-step" onClick={addStep}>+ Add another step</button>}
      {!ended && doc.junctions.length < LIMITS.junctions.max && <button type="button" class="quiet" id="add-ending" onClick={addEnding}>+ Add an ending</button>}
    </li>
  );
  const cards = doc.junctions.map((j, i) => (
    <Step
      key={j.id}
      doc={doc}
      index={i}
      enter={() => setAt(j.id)}
      change={(x) => setStep(i, x)}
      branch={(choice) => branchOff(j.id, choice)}
      move={(by) => moveStep(i, by)}
      remove={() => arrange(without(steps(), i))}
    />
  ));

  return (
    <>
      <header class="story">
        <Area id="c-title" class="title" name="Title" placeholder="Title of your story" value={doc.title} max={120} rows={1} oneLine onChange={(title) => patch({ title })} />
      </header>

      <ol class="script">{ended ? [...cards.slice(0, last), add, cards[last]] : [...cards, add]}</ol>

      <details class="fold more">
        <summary>More tools</summary>
        <ul class="tools">
          <li><button type="button" onClick={() => setPanel('limits')}><strong>Limits{doc.state.length > 0 && ` (${doc.state.length})`}</strong><span class="meta">Money, time or trust that can run out</span></button></li>
          <li><button type="button" onClick={() => setPanel('sources')}><strong>Sources and links{doc.citations.length > 0 && ` (${doc.citations.length})`}</strong><span class="meta">For anything readers may want to check</span></button></li>
          {signedIn && <li><button type="button" onClick={() => setPanel('help')}><strong>Ask for a second opinion</strong><span class="meta">AI tools that ask questions and never change your words</span></button></li>}
        </ul>
        {entry.id ? <Keep id={entry.id} /> : !signedIn && saved.state !== 'new' && <p class="row"><Confirm label="Delete this story" yes="Yes, delete it" onConfirm={() => { forget(); location.reload(); }} /></p>}
      </details>

      <div class="actions" role="group" aria-label="Actions">
        <p class="meta"><span role="status">{state}</span>{saved.state === 'failed' && <button type="button" class="quiet" onClick={() => void save()}>Try again</button>}</p>
        {signedIn && <button type="button" class="btn" onClick={() => void preview()}>Preview</button>}
        <button type="button" class="btn primary" onClick={openPublish}>Publish</button>
      </div>

      <Drawer open={panel !== null} close={() => setPanel(null)} title={{ limits: 'Limits', sources: 'Sources and links', help: 'A second opinion', publish: missing.length ? 'Almost there' : 'Before it goes out' }[panel ?? 'help']}>
        {panel === 'limits' && (
          <>
            <p class="hint">A limit is something that can run out as the story goes on, such as money, time or trust. Then open ‘Options’ under a step to say how each choice changes it.</p>
            <Vars vars={doc.state} onChange={(next) => patch({ state: next })} />
          </>
        )}
        {panel === 'sources' && (
          <>
            <Sources list={doc.citations} onChange={(citations) => patch({ citations })} />
            {signedIn && (
              <>
                <h3>Link a step to another story here</h3>
                {which}
                <Links key={step.id} junction={step} change={(j) => setStep(index, j)} />
              </>
            )}
          </>
        )}
        {panel === 'publish' && missing.length > 0 && <Checks issues={missing} fix={fix} />}
        {panel === 'publish' && !missing.length && (
          <>
            <Area id="c-summary" label="What is it about, in one line?" rows={2} max={400} oneLine value={doc.standfirst} onChange={(standfirst) => patch({ standfirst })} />
            <fieldset class="kinds">
              <legend>Where does it come from?</legend>
              {STAMPS.map(([s, name, note]) => (
                <label class="check"><input type="radio" name="stamp" checked={doc.stamp === s} onChange={() => patch({ stamp: s })} /><span><strong>{name}</strong><span class="hint">{note}</span></span></label>
              ))}
            </fieldset>
            {doc.stamp === 'DOCUMENTED' && <Sources list={doc.citations} onChange={(citations) => patch({ citations })} />}
            {warnings.length > 0 && (
              <details class="fold">
                <summary>Worth a look ({warnings.length})</summary>
                <IssueButtons items={warnings.slice(0, 8)} go="Look" fix={fix} />
              </details>
            )}
            <details class="fold">
              <summary>More details (optional)</summary>
              <div class="stack">
                <label>Subject
                  <select value={doc.pillar} onChange={(e) => patch({ pillar: text(e) as PassageDoc['pillar'] })}>
                    {Object.entries(data.pillars).map(([id, name]) => <option value={id}>{name}</option>)}
                  </select>
                </label>
                <Line label="Job or topic" value={doc.domain} max={60} placeholder="Water repairs" onChange={(domain) => patch({ domain })} />
                <Line label="When and where" value={doc.setting} max={80} placeholder="A market town, February" onChange={(setting) => patch({ setting })} />
                <label>How it was written
                  <select value={doc.aiDisclosure} onChange={(e) => patch({ aiDisclosure: text(e) as Disclosure })}>
                    {allowed.map((d) => <option value={d}>{DISCLOSURE_LABEL[d]}</option>)}
                  </select>
                </label>
              </div>
            </details>
            {signedIn ? (
              <>
                {answer && <p class="problems" role="alert">{answer}</p>}
                <p class="row">
                  <button type="button" class="btn primary" onClick={() => void publish()}>Send for review</button>
                  <button type="button" class="quiet" onClick={() => setPanel(null)}>Keep writing</button>
                </p>
                <p class="hint">A person reads every story before it goes live. The answer will be in your Library, and you can take your story back at any time.</p>
              </>
            ) : (
              <div class="join">
                <h3>Create an account to publish it</h3>
                <p class="hint">You only need a username. Your story is kept on this device, and will be here when you come back.</p>
                <p class="row">
                  <a class="btn primary" href="/register?next=%2Fcreate">Create an account</a>
                  <a class="quiet" href="/sign-in?next=%2Fcreate">Sign in</a>
                </p>
              </div>
            )}
          </>
        )}
        {signedIn && (
          <div hidden={panel !== 'help'} class="help">
            <p class="hint">These AI tools ask questions about your story. They never change your words. If you use one, we tell your readers.</p>
            <div ref={tools}></div>
            {which}
            <StepHelp key={step.id} passage={() => known.current.id} enabled={data.ai.enabled} n={index + 1} junction={step} change={(j) => setStep(index, j)} />
          </div>
        )}
      </Drawer>
    </>
  );
}

const stepName = (doc: PassageDoc, i: number) => (i > 0 && i === doc.junctions.length - 1 && isEnding(doc.junctions[i]) ? 'The ending' : `Step ${i + 1}`);

/** Waits for the page to catch up, then puts the cursor where the author is needed. */
function focusOn(id: string) {
  setTimeout(() => {
    const el = document.getElementById(id);
    el?.closest('details')?.setAttribute('open', '');
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'center' });
  }, 60);
}

/** One slide-over for everything optional. The browser keeps the keyboard inside it and closes it on Esc. */
function Drawer(p: { open: boolean; close: () => void; title: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (p.open && !d.open) d.showModal();
    else if (!p.open && d.open) d.close();
  }, [p.open]);
  return (
    <dialog ref={ref} class="drawer side" aria-labelledby="side-title" onClose={p.close} onClick={(e) => e.target === ref.current && p.close()}>
      <div class="side-head">
        <h2 id="side-title">{p.title}</h2>
        <button type="button" class="btn" onClick={p.close}>Close</button>
      </div>
      <div class="side-body">{p.children}</div>
    </dialog>
  );
}

const IssueButtons = ({ items, go, fix }: { items: Issue[]; go: string; fix: (i: Issue) => void }) => (
  <ul class="checks">{items.map((i) => <li><button type="button" onClick={() => fix(i)}><span>{i.message}</span><span class="go">{go}</span></button></li>)}</ul>
);
const Checks = ({ issues, fix }: { issues: Issue[]; fix: (i: Issue) => void }) => (
  <>
    <p role="status">{issues.length === 1 ? 'One thing is' : `${issues.length} things are`} still missing. Press one to go to it.</p>
    <IssueButtons items={issues.slice(0, 12)} go="Go" fix={fix} />
    {issues.length > 12 && <p class="hint">There are {issues.length - 12} more. You will see them when you have fixed these.</p>}
  </>
);

const Line = (p: { label: string; value: string; max: number; placeholder?: string; onChange: (v: string) => void }) => (
  <label>{p.label}<input value={p.value} maxLength={p.max} placeholder={p.placeholder} onInput={(e) => p.onChange(text(e))} /></label>
);

/** A box that grows with its text. `name` is for screen readers when the page does not show a label. */
function Area(p: { id?: string; label?: string; name?: string; class?: string; value: string; rows: number; max: number; placeholder?: string; oneLine?: boolean; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const t = ref.current!;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + (t.offsetHeight - t.clientHeight)}px`;
  };
  useEffect(fit, [p.value]);
  useEffect(() => {
    void document.fonts.ready.then(() => ref.current && fit());
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);
  const box = (
    <textarea
      ref={ref}
      id={p.id}
      class={p.class}
      aria-label={p.name}
      rows={p.rows}
      maxLength={p.max}
      placeholder={p.placeholder}
      value={p.value}
      onKeyDown={(e) => p.oneLine && e.key === 'Enter' && e.preventDefault()}
      onInput={(e) => p.onChange(p.oneLine ? text(e).replace(/\s*\n\s*/g, ' ') : text(e))}
    />
  );
  return p.label ? <label>{p.label}{box}</label> : box;
}

interface StepProps {
  doc: PassageDoc;
  index: number;
  enter: () => void;
  change: (j: JunctionDoc) => void;
  branch: (choice: string) => void;
  move: (by: number) => void;
  remove: () => void;
}
/** One step: what is happening, and what a person could do about it. Or, at the end, how it all turns out. */
function Step(p: StepProps) {
  const { doc, index: i } = p;
  const j = doc.junctions[i]!;
  const all = doc.junctions;
  const ending = isEnding(j);
  const final = ending && i > 0 && i === all.length - 1;
  // Choices put away by ‘The story ends here’ come back if the author changes their mind.
  const put = useRef<Choice[]>([]);
  const toggle = () => {
    if (!ending) put.current = j.choices;
    p.change({ ...j, choices: ending ? (put.current.length ? put.current : [newChoice(), newChoice()]) : [] });
  };
  const words = countWords(j.body);
  const from = all.flatMap((x, n) => x.choices.flatMap((c, k) => (!c.ending && c.next === j.id ? [{ n, k }] : [])));
  // Only worth saying when readers do not simply arrive from the step above.
  const plain = from.length === all[i - 1]?.choices.length && from.every((f) => f.n === i - 1);
  const origins = from.map((f) => `step ${f.n + 1}, choice ${f.k + 1}`).join('; ');
  const canUp = i > 0 && !final && !(i === 1 && ending);
  const canDown = i < all.length - 1 && !isEnding(all[i + 1]);
  return (
    <li class={final ? 'step final' : 'step'} onFocusCapture={p.enter}>
      <span class="key" aria-hidden="true">{final ? '' : i + 1}</span>
      <section aria-label={stepName(doc, i)}>
        <Area
          id={`b-${j.id}`}
          class="situation"
          label={ending ? 'How does it end?' : i ? 'What happens next?' : 'How does it begin?'}
          placeholder={ending ? 'A line or two is enough.' : i ? undefined : 'It is 3 am. A pipe has burst upstairs, and the owner is not picking up the phone.'}
          rows={ending ? 2 : 3}
          max={4000}
          value={j.body}
          onChange={(body) => p.change({ ...j, body })}
        />
        {words > LIMITS.junctionWords.max && <p class="hint">That is {words} words. Try to make it a little shorter.</p>}
        {i > 0 && !plain && from.length > 0 && <p class="hint">Readers come here from {origins}.</p>}
        {final && !from.length && <p class="hint row">Every choice already has its own ending, so you can leave this out. <button type="button" class="quiet" onClick={p.remove}>Remove it</button></p>}

        {!ending && (
          <>
            <h2 class="ask">What could they do?</h2>
            <ol class="cards">
              {j.choices.map((c, k) => (
                <ChoiceCard
                  key={c.id}
                  n={k + 1}
                  choice={c}
                  here={i}
                  doc={doc}
                  change={(x) => p.change({ ...j, choices: replaceAt(j.choices, k, x) })}
                  remove={j.choices.length > LIMITS.choices.min ? () => p.change({ ...j, choices: without(j.choices, k) }) : undefined}
                  branch={() => p.branch(c.id)}
                />
              ))}
            </ol>
          </>
        )}

        {!final && (
          <div class="step-foot">
            {!ending && j.choices.length < LIMITS.choices.max && <button type="button" class="quiet" onClick={() => { const c = newChoice(); p.change({ ...j, choices: [...j.choices, c] }); focusOn(`c-${c.id}`); }}>+ Another choice</button>}
            <details class="fold">
              <summary>Options<span class="sr"> for step {i + 1}</span></summary>
              <div class="vars">
                <Line label="Name this step" value={j.title} max={120} placeholder="If empty, we use the first sentence" onChange={(title) => p.change({ ...j, title })} />
                {j.choices.map((c, k) => <ChoiceExtras key={c.id} n={k + 1} choice={c} doc={doc} change={(x) => p.change({ ...j, choices: replaceAt(j.choices, k, x) })} />)}
                {i > 0 && <label class="check"><input type="checkbox" checked={ending} onChange={toggle} /> <span>The story ends here, with nothing to choose</span></label>}
              </div>
              <p class="row">
                {canUp && <button type="button" class="quiet" onClick={() => p.move(-1)}>Move up</button>}
                {canDown && <button type="button" class="quiet" onClick={() => p.move(1)}>Move down</button>}
                {all.length > 2 && <Confirm label="Remove this step" yes="Yes, remove it" onConfirm={p.remove} />}
              </p>
            </details>
          </div>
        )}
      </section>
    </li>
  );
}

/** A two-step button, used instead of a browser dialog. */
function Confirm({ label, yes, onConfirm }: { label: string; yes: string; onConfirm: () => void }) {
  const [asked, setAsked] = useState(false);
  return asked ? (
    <span class="row">
      <button type="button" class="btn danger" onClick={onConfirm}>{yes}</button>
      <button type="button" class="quiet" onClick={() => setAsked(false)}>Keep it</button>
    </span>
  ) : (
    <button type="button" class="quiet" onClick={() => setAsked(true)}>{label}</button>
  );
}

/** One thing a person could do, and what comes of it. Where it leads is already settled, and can be changed in one press. */
function ChoiceCard(p: { n: number; choice: Choice; here: number; doc: PassageDoc; change: (c: Choice) => void; remove?: () => void; branch: () => void }) {
  const { choice: c, doc } = p;
  const put = (x: Partial<Choice>) => p.change({ ...c, ...x });
  const next = doc.junctions[p.here + 1];
  const place = (i: number) => (stepName(doc, i) === 'The ending' ? 'Then comes the ending' : `Then on to step ${i + 1}`);
  return (
    <li>
      <fieldset>
        <legend class="sr">Choice {p.n}</legend>
        <input id={`c-${c.id}`} class="label" aria-label={`Choice ${p.n}`} value={c.label} maxLength={220} placeholder={(p.here ? ['One thing they could do', 'Something else they could do'] : ['Break the lock', 'Wait for the owner'])[p.n - 1] ?? 'Another choice'} onInput={(e) => put({ label: text(e) })} onKeyDown={(e) => e.key === 'Enter' && focusOn(`o-${c.id}`)} />
        <Area id={`o-${c.id}`} class="after" name={c.ending ? `How the story ends after choice ${p.n}` : `What happens after choice ${p.n} (optional)`} placeholder={c.ending ? 'How does the story end if they do?' : 'What happens if they do? (optional)'} rows={1} max={1600} value={c.outcome} onChange={(outcome) => put({ outcome })} />
        <div class="then">
          <select
            id={`l-${c.id}`}
            aria-label={`After choice ${p.n}`}
            value={c.ending ? '@end' : (c.next ?? '')}
            onChange={(e) => {
              const v = text(e);
              if (v === '@new') p.branch();
              else if (v === '@end') put({ ending: true, next: null });
              else put({ ending: false, next: v || null });
            }}
          >
            {!c.ending && !c.next && <option value="">Then… choose what comes next</option>}
            {next && <option value={next.id}>{place(p.here + 1)}</option>}
            <option value="@end">Then the story ends</option>
            {doc.junctions.length < LIMITS.junctions.max && <option value="@new">Then a new step of its own</option>}
            {doc.junctions.map((j, i) => i !== p.here && i !== p.here + 1 && <option value={j.id}>{place(i)}</option>)}
          </select>
          {p.remove && <button type="button" class="quiet" aria-label={`Remove choice ${p.n}`} onClick={p.remove}>Remove</button>}
        </div>
      </fieldset>
    </li>
  );
}

/** What a choice says about the reader. It only feeds their private Instinct Profile. */
const LEAN_ASKS = [{ ask: 'Cautious or bold?', names: ['Cautious', 'Bold'] }, { ask: 'By the rules?', names: ['Follows the rules', 'Improvises'] }];

/** Everything else a choice can carry. Nobody needs it, so it waits under ‘Options’. */
function ChoiceExtras(p: { n: number; choice: Choice; doc: PassageDoc; change: (c: Choice) => void }) {
  const { choice: c, doc } = p;
  const put = (x: Partial<Choice>) => p.change({ ...c, ...x });
  const vars = doc.state;
  const lean = (pair: readonly Lean[]) => c.leans.find((l) => pair.includes(l)) ?? '';
  const setLean = (pair: readonly Lean[], to: string) => put({ leans: [...c.leans.filter((l) => !pair.includes(l)), ...pair.filter((l) => l === to)] });
  return (
    <fieldset class="var">
      <legend>Choice {p.n}{c.label && `: ${c.label}`}</legend>
      {vars.length > 0 && (
        <>
          <Rules title="Changes" add="Change a limit" items={c.effects} vars={vars} max={5} onChange={(effects) => put({ effects })}
            blank={(v): Effect => ({ key: v.key, op: v.kind === 'number' ? 'add' : 'set', value: blankValue[v.kind] })}
            ops={(v) => (v.kind === 'number' ? [['add', 'goes up or down by'], ['set', 'becomes']] : [['set', 'becomes']])} />
          <Rules title="Only if" add="Only show this choice if…" items={c.requires} vars={vars} max={3} onChange={(requires) => put({ requires })}
            blank={(v): Condition => ({ key: v.key, op: v.kind === 'number' ? 'gte' : 'eq', value: blankValue[v.kind] })}
            ops={(v) => (v.kind === 'number' ? [['gte', 'is at least'], ['lte', 'is at most'], ['eq', 'is exactly']] : [['eq', 'is'], ['ne', 'is not']])} />
        </>
      )}
      <div class="pair">
        {LEANS.map((pair, i) => (
          <label>
            {LEAN_ASKS[i]!.ask}
            <select value={lean(pair)} onChange={(e) => setLean(pair, text(e))}>
              <option value="">Neither</option>
              {pair.map((l, k) => <option value={l}>{LEAN_ASKS[i]!.names[k]}</option>)}
            </select>
          </label>
        ))}
      </div>
      {doc.stamp === 'DOCUMENTED' && (
        <label class="check"><input id={`r-${c.id}`} type="checkbox" checked={c.onRecord} onChange={(e) => put({ onRecord: e.currentTarget.checked })} /> <span>This is what really happened</span></label>
      )}
    </fieldset>
  );
}

function ValueInput({ v, value, label, onChange }: { v: StateVar; value: number | string | boolean; label: string; onChange: (x: number | string | boolean) => void }) {
  if (v.kind === 'flag') {
    return (
      <select aria-label={label} value={value ? 'yes' : 'no'} onChange={(e) => onChange(text(e) === 'yes')}>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    );
  }
  if (v.kind === 'text') return <input aria-label={label} value={String(value)} maxLength={40} onInput={(e) => onChange(text(e))} />;
  return <input aria-label={label} type="number" step="any" value={String(value)} onInput={(e) => text(e) !== '' && onChange(Number(text(e)) || 0)} />;
}

const blankValue = { number: 0, text: '', flag: false } as const;

function Vars({ vars, onChange }: { vars: StateVar[]; onChange: (v: StateVar[]) => void }) {
  const add = () => {
    const key = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'].find((k) => !vars.some((v) => v.key === k))!;
    onChange([...vars, { key, label: '', kind: 'number', initial: 0, prefix: '', suffix: '' }]);
  };
  return (
    <div class="vars">
      {vars.map((v, i) => {
        const put = (p: Partial<StateVar>) => onChange(replaceAt(vars, i, { ...v, ...p }));
        return (
          <fieldset class="var" key={v.key}>
            <legend class="sr">{v.label || `Limit ${i + 1}`}</legend>
            <Line label="What is it?" value={v.label} max={28} placeholder="Time left" onChange={(label) => put({ label })} />
            <div class="pair">
              <label>Kept as
                <select value={v.kind} onChange={(e) => { const kind = text(e) as StateVar['kind']; put({ kind, initial: blankValue[kind] }); }}>
                  <option value="number">A number</option>
                  <option value="text">Words</option>
                  <option value="flag">Yes or no</option>
                </select>
              </label>
              <label>Starts at<ValueInput v={v} value={v.initial} label={`Starts at, ${v.label || 'limit'}`} onChange={(initial) => put({ initial })} /></label>
              {v.kind === 'number' && <Line label="Sign in front" value={v.prefix ?? ''} max={4} placeholder="£" onChange={(prefix) => put({ prefix })} />}
              {v.kind === 'number' && <Line label="Word after" value={v.suffix ?? ''} max={12} placeholder="hours" onChange={(suffix) => put({ suffix })} />}
            </div>
            <button type="button" class="quiet" onClick={() => onChange(without(vars, i))} aria-label={`Remove ${v.label || 'limit'}`}>Remove</button>
          </fieldset>
        );
      })}
      {vars.length < LIMITS.stateVars && <button type="button" class="btn" onClick={add}>Add a limit</button>}
    </div>
  );
}

/** Changes and conditions share an editor: a limit, a relation and a value, all picked from lists. */
function Rules<T extends Effect | Condition>(p: {
  title: string;
  add: string;
  items: T[];
  vars: StateVar[];
  max: number;
  onChange: (items: T[]) => void;
  blank: (v: StateVar) => T;
  ops: (v: StateVar) => [string, string][];
}) {
  return (
    <div class="rules">
      {p.items.map((r, i) => {
        const v = p.vars.find((x) => x.key === r.key) ?? p.vars[0]!;
        const put = (x: object) => p.onChange(replaceAt(p.items, i, { ...r, ...x } as T));
        return (
          <div class="row">
            <span class="meta">{p.title}</span>
            <select aria-label="Limit" value={r.key} onChange={(e) => p.onChange(replaceAt(p.items, i, p.blank(p.vars.find((x) => x.key === text(e))!)))}>
              {p.vars.map((x) => <option value={x.key}>{x.label || 'Unnamed'}</option>)}
            </select>
            <select aria-label="How" value={r.op} onChange={(e) => put({ op: text(e) })}>
              {p.ops(v).map(([op, label]) => <option value={op}>{label}</option>)}
            </select>
            <ValueInput v={v} value={r.value} label="Value" onChange={(value) => put({ value })} />
            <button type="button" class="quiet" aria-label={`Remove: ${p.title} ${v.label}`} onClick={() => p.onChange(without(p.items, i))}>Remove</button>
          </div>
        );
      })}
      {p.items.length < p.max && <div><button type="button" class="quiet" onClick={() => p.onChange([...p.items, p.blank(p.vars[0]!)])}>+ {p.add}</button></div>}
    </div>
  );
}

function Sources({ list, onChange }: { list: Citation[]; onChange: (c: Citation[]) => void }) {
  return (
    <div class="vars">
      <p class="hint">Add anything readers can check for themselves. To point to a source in your text, write [^1] for the first, [^2] for the second and so on.</p>
      {list.map((c, i) => {
        const put = (x: Partial<Citation>) => onChange(replaceAt(list, i, { ...c, ...x }));
        return (
          <fieldset class="var">
            <legend>Source {i + 1}</legend>
            <Line label="Title" value={c.title} max={240} onChange={(title) => put({ title })} />
            <Line label="Web address" value={c.url} max={500} placeholder="https://" onChange={(url) => put({ url: url.trim() })} />
            <div class="pair">
              <Line label="Who published it" value={c.publisher} max={120} onChange={(publisher) => put({ publisher })} />
              <Line label="Date" value={c.date} max={40} placeholder="8 September 1854" onChange={(date) => put({ date })} />
            </div>
            <button type="button" class="quiet" onClick={() => onChange(without(list, i))}>Remove source {i + 1}</button>
          </fieldset>
        );
      })}
      {list.length < 30 && <button type="button" class="btn" onClick={() => onChange([...list, { title: '', publisher: '', url: '', date: '' }])}>Add a source</button>}
    </div>
  );
}

interface Found { id: string; title: string; context: string; stamp: string }
function Links({ junction: j, change }: { junction: JunctionDoc; change: (j: JunctionDoc) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const t = setTimeout(async () => {
      const res = await fetch(`/api/junctions?q=${encodeURIComponent(q)}`);
      if (res.ok) setFound(((await res.json()) as { results: Found[] }).results.filter((r) => !j.links.some((l) => l.to === r.id)));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const add = (f: Found) => {
    change({ ...j, links: [...j.links, { to: f.id, type: 'REFERENCES', title: f.title }] });
    setQ('');
  };
  return (
    <div class="stack">
      {j.links.map((l, i) => (
        <div class="row">
          <select aria-label="How it relates" value={l.type} onChange={(e) => change({ ...j, links: replaceAt(j.links, i, { ...l, type: text(e) as Link['type'] }) })}>
            <option value="REFERENCES">Is like</option>
            <option value="CONTRADICTS">Shows the opposite of</option>
          </select>
          <span>{l.title || l.to}</span>
          <button type="button" class="quiet" onClick={() => change({ ...j, links: without(j.links, i) })}>Remove</button>
        </div>
      ))}
      {j.links.length < 3 && (
        <>
          <Line label="Find a story (optional)" value={q} max={80} onChange={setQ} />
          {found.length > 0 && <ul class="results">{found.map((f) => <li><button type="button" onClick={() => add(f)}>{f.title} <span class="meta">{f.context}</span></button></li>)}</ul>}
        </>
      )}
    </div>
  );
}

const DORMANT = 'AI tools inactive — add NVIDIA_API_KEY or AI_API_KEY to activate';
function StepHelp({ passage, enabled, n, junction: j, change }: { passage: () => string | null; enabled: boolean; n: number; junction: JunctionDoc; change: (j: JunctionDoc) => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [links, setLinks] = useState<{ id: string; type: string; reason: string; title: string }[]>([]);
  const [draft, setDraft] = useState<{ title: string; body: string; choices: { id: string; label: string; outcome: string }[]; notes: string[]; sourceLanguage: string } | null>(null);

  const ask = async <T,>(tool: string, use: (result: T) => void) => {
    setBusy(true);
    setNote('');
    try {
      const waits: Promise<unknown>[] = [];
      document.dispatchEvent(new CustomEvent('cl:before-ai', { detail: waits }));
      await Promise.all(waits);
      const res = await fetch(`/api/ai/${tool}`, { method: 'POST', body: new URLSearchParams({ passage: passage() ?? '', junction: j.id }), headers: { accept: 'application/json', ...tokenHeader() } });
      const reply = (await res.json()) as { ok: boolean; result?: T; message?: string };
      if (reply.ok && reply.result) use(reply.result);
      else setNote(reply.message ?? 'That did not work.');
    } catch {
      setNote('That did not work. Please check your connection.');
    }
    setBusy(false);
  };
  const apply = async () => {
    if (!draft) return;
    await fetch(`/api/passages/${passage()}/translated`, { method: 'POST', headers: tokenHeader() });
    document.dispatchEvent(new CustomEvent('cl:disclosure', { detail: 'translated with AI' }));
    change({
      ...j,
      title: draft.title.slice(0, 120),
      body: draft.body.slice(0, 4000),
      choices: j.choices.map((c) => {
        const t = draft.choices.find((x) => x.id === c.id);
        return t ? { ...c, label: t.label.slice(0, 220), outcome: t.outcome.slice(0, 1600) } : c;
      }),
    });
    setDraft(null);
  };
  return (
    <details class="fold" data-ai-state={enabled ? 'active' : 'dormant'}>
      <summary>Translate step {n}, or find stories like it{!enabled && ' (inactive)'}</summary>
      <div class="stack">
        <p class="row">
          <button type="button" class="btn" disabled={!enabled || busy} onClick={() => ask<NonNullable<typeof draft>>('translate', setDraft)}>Translate into English</button>
          <button type="button" class="btn" disabled={!enabled || busy} onClick={() => ask<{ suggestions: typeof links }>('crosslinks', (r) => { setLinks(r.suggestions); if (!r.suggestions.length) setNote('We found no similar stories yet.'); })}>Find similar stories</button>
        </p>
        {!enabled && <p class="hint">{DORMANT}</p>}
        <p class="hint" role="status">{busy ? 'Reading…' : note}</p>
        {links.map((l) => (
          <div class="ai-result">
            <p class="meta">Suggested by AI</p>
            <p><strong>{l.title}</strong></p>
            <p>{l.reason}</p>
            {l.type !== 'FORKS_INTO' && j.links.length < 3 && !j.links.some((x) => x.to === l.id) && (
              <button type="button" class="quiet" onClick={() => change({ ...j, links: [...j.links, { to: l.id, type: l.type as Link['type'], title: l.title }] })}>Add this link</button>
            )}
          </div>
        ))}
        {draft && (
          <div class="ai-result">
            <p class="meta">Translated by AI from {draft.sourceLanguage}. Compare it with your own text before you use it.</p>
            <p><strong>{draft.title}</strong></p>
            <p>{draft.body}</p>
            <ul>{draft.choices.map((c) => <li>{c.label}. {c.outcome}</li>)}</ul>
            {draft.notes.length > 0 && <p>To check: {draft.notes.join('; ')}</p>}
            <div class="row"><button type="button" class="btn" onClick={apply}>Use this translation</button><button type="button" class="quiet" onClick={() => setDraft(null)}>Discard</button></div>
          </div>
        )}
      </div>
    </details>
  );
}

const Keep = ({ id }: { id: string }) => (
  <details class="fold keep">
    <summary>Export or delete</summary>
    <p class="row">
      <a class="quiet" href={`/create/passage/${id}/export.md`} download>Export as Markdown</a>
      <a class="quiet" href={`/create/passage/${id}/export.json`} download>Export as JSON</a>
    </p>
    <form method="post" action={`/create/passage/${id}/delete`}>
      <input type="hidden" name="csrf" value={tokenHeader()['x-csrf-token']} />
      <p class="hint">This deletes it for ever, with any links to it.</p>
      <button class="btn danger">Delete permanently</button>
    </form>
  </details>
);

// Last, so that everything above is ready before the first render.
const root = document.querySelector<HTMLElement>('[data-composer]');
const source = document.getElementById('composer-data');
if (root && source) render(<Composer data={JSON.parse(source.textContent!) as Data} />, root);
