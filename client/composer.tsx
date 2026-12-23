/** @jsxImportSource preact */
// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
/**
 * The page for writing a Passage. It shows a title, one step at a time and three buttons. Anything a beginner can do
 * without waits in a drawer. It saves as you type and runs the same checks as the server on every change.
 */
import { type ComponentChildren, render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { LIMITS } from '../src/config';
import { randomId } from '../src/lib/crypto';
import { DISCLOSURE_LABEL, STAMP_LABEL, type Lean, LEANS } from '../src/lib/labels';
import { isAutoTitle } from '../src/lib/naming';
import type { Choice, Citation, Condition, Disclosure, Effect, JunctionDoc, Link, PassageDoc, Stamp, StateVar } from '../src/lib/schema';
import { countWords, numbered } from '../src/lib/text';
import { type Issue, validatePassage } from '../src/lib/validator';
import { tokenHeader } from './token';

interface Data {
  id: string | null;
  slug: string | null;
  aiFloor: Disclosure | null;
  doc: PassageDoc;
  pillars: Record<string, string>;
  ai: { enabled: boolean };
}
type Panel = 'constraints' | 'sources' | 'check' | 'publish';
type Saved = { state: 'new' | 'saved' | 'saving' | 'waiting' | 'failed'; note?: string };

const DISCLOSURES = Object.keys(DISCLOSURE_LABEL) as Disclosure[];
const STAMPS: [Stamp, string][] = [
  ['DOCUMENTED', 'It really happened, and you can show readers where they can check it.'],
  ['LIVED REPORT', 'It happened to you. Do not use real names.'],
  ['SCENARIO', 'You made it up. We will tell readers that.'],
];
const newChoice = (): Choice => ({ id: `ch_${randomId()}`, label: '', outcome: '', next: null, ending: false, onRecord: false, effects: [], requires: [], leans: [] });
const newStep = (): JunctionDoc => ({ id: `jn_${randomId()}`, title: '', body: '', choices: [newChoice(), newChoice()], links: [] });
const replaceAt = <T,>(list: T[], i: number, item: T) => list.map((x, n) => (n === i ? item : x));
const without = <T,>(list: T[], i: number) => list.filter((_, n) => n !== i);
const text = (e: Event) => (e.currentTarget as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
const announce = (words: string) => (document.getElementById('live')!.textContent = words);

/** The first step in the list is always the one the story opens with. Names made from the text are left out while writing. */
function opened(doc: PassageDoc): PassageDoc {
  const first = doc.junctions.find((j) => j.id === doc.start);
  const steps = first ? [first, ...doc.junctions.filter((j) => j !== first)] : doc.junctions.length ? doc.junctions : [newStep()];
  return { ...doc, start: steps[0]!.id, junctions: steps.map((j) => (isAutoTitle(j.title, j.body) ? { ...j, title: '' } : j)) };
}

function Composer({ data }: { data: Data }) {
  const [doc, setDoc] = useState(() => opened(data.doc));
  const [at, setAt] = useState(doc.junctions[0]!.id);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [saved, setSaved] = useState<Saved>({ state: data.id ? 'saved' : 'new' });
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
    timer.current = window.setTimeout(save, 1400);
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
    const drawn = document.getElementById('notes-tools')!;
    drawn.hidden = false;
    tools.current?.append(drawn);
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

  const setStep = (i: number, j: JunctionDoc) => patch({ junctions: replaceAt(latest.current.junctions, i, j) });
  const setSteps = (junctions: JunctionDoc[]) => patch({ junctions, start: junctions[0]!.id });
  const addStep = () => {
    const j = newStep();
    setSteps([...latest.current.junctions, j]);
    setAt(j.id);
    focusOn(`b-${j.id}`);
  };
  /** Adds a step for a choice to lead to, and leaves the author where they are. */
  const branch = (step: number, choice: number) => {
    const j = newStep();
    const from = latest.current.junctions[step]!;
    const linked = { ...from, choices: replaceAt(from.choices, choice, { ...from.choices[choice]!, next: j.id, ending: false }) };
    const steps = [...replaceAt(latest.current.junctions, step, linked), j];
    setSteps(steps);
    announce(`Step ${steps.length} added`);
  };
  const removeStep = (i: number) => {
    const gone = latest.current.junctions[i]!.id;
    const left = without(latest.current.junctions, i).map((j) => ({ ...j, choices: j.choices.map((c) => (c.next === gone ? { ...c, next: null } : c)) }));
    setSteps(left);
    setAt(left[Math.max(0, i - 1)]!.id);
  };
  const moveStep = (i: number, by: number) => {
    const list = [...latest.current.junctions];
    list.splice(i + by, 0, ...list.splice(i, 1));
    setSteps(list);
  };

  /** Goes to the exact box that needs attention. */
  const fix = (i: Issue) => {
    if (/^(source|no-sources)/.test(i.code)) return setPanel('sources');
    if (i.code.startsWith('state') && !i.junctionId) return setPanel('constraints');
    setPanel(null);
    if (i.junctionId) setAt(i.junctionId);
    if (i.code === 'junction-count') return focusOn('add-step');
    const first = i.code === 'no-choices' && latest.current.junctions.find((j) => j.id === i.junctionId)?.choices[0];
    if (first) return focusOn(`c-${first.id}`);
    focusOn(i.choiceId ? `${/dead-end|missing-target|self-loop/.test(i.code) ? 'l' : i.code === 'choice-outcome' ? 'o' : 'c'}-${i.choiceId}` : i.junctionId ? `b-${i.junctionId}` : i.code === 'standfirst' ? 'c-summary' : 'c-title');
  };

  const errors = issues.filter((i) => i.level === 'error');
  const preview = async () => {
    if ((await save()) && known.current.slug) location.assign(`/p/${known.current.slug}`);
    else announce('Write something first, then preview it.');
  };
  const publish = async () => {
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
  const allowed = DISCLOSURES.filter((d) => DISCLOSURES.indexOf(d) >= (floor ? DISCLOSURES.indexOf(floor) : 0));
  const state = { new: 'We save as you type', saved: 'Saved', saving: 'Saving…', waiting: 'Not saved yet', failed: saved.note ?? 'Not saved' }[saved.state];
  const unfinished = (id: string) => errors.some((i) => i.junctionId === id);

  return (
    <>
      <header class="story">
        <Area id="c-title" class="title" name="Title" placeholder="Give your story a title" value={doc.title} max={120} rows={1} oneLine onChange={(title) => patch({ title })} />
        <Area id="c-summary" class="summary" name="One-line summary" placeholder="What is your story about? One line is enough." value={doc.standfirst} max={400} rows={1} oneLine onChange={(standfirst) => patch({ standfirst })} />
        <fieldset class="kinds">
          <legend class="sr">Type of story</legend>
          <div class="choices-row">
            {STAMPS.map(([s]) => (
              <label><input type="radio" name="stamp" checked={doc.stamp === s} onChange={() => patch({ stamp: s })} /><span>{STAMP_LABEL[s]}</span></label>
            ))}
          </div>
          <p class="hint" aria-live="polite">{STAMPS.find(([s]) => s === doc.stamp)![1]}</p>
        </fieldset>
      </header>

      <nav class="switcher" aria-label="Steps">
        <ol class="step-tabs">
          {doc.junctions.map((j, i) => (
            <li>
              <button type="button" aria-current={i === index ? 'step' : undefined} onClick={() => setAt(j.id)}>
                <i class={unfinished(j.id) ? 'dot' : 'dot done'} aria-hidden="true"></i>Step {i + 1}<span class="sr">{unfinished(j.id) ? ', not finished' : ', complete'}</span>
              </button>
            </li>
          ))}
          {doc.junctions.length < LIMITS.junctions.max && <li><button type="button" id="add-step" onClick={addStep}>+ Add step</button></li>}
        </ol>
      </nav>

      <StepCard
        key={step.id}
        doc={doc}
        index={index}
        change={(j) => setStep(index, j)}
        branch={(choice) => branch(index, choice)}
        go={(id) => { setAt(id); focusOn(`b-${id}`); }}
        move={(by) => moveStep(index, by)}
        remove={() => removeStep(index)}
      />

      <div class="extras">
        <button type="button" class="quiet" onClick={() => setPanel('constraints')}>{doc.state.length ? `Constraints (${doc.state.length})` : '+ Add constraints (optional)'}</button>
        <button type="button" class="quiet" onClick={() => setPanel('sources')}>{doc.citations.length ? `Sources (${doc.citations.length})` : '+ Add sources'}</button>
        <button type="button" class="quiet" onClick={() => setPanel('check')}>Check draft</button>
      </div>

      {entry.id && <Keep id={entry.id} />}

      <div class="actions" role="group" aria-label="Actions">
        <p class="meta" role="status">{state}</p>
        <button type="button" class="quiet" onClick={() => void save()}>Save draft</button>
        <button type="button" class="btn" onClick={() => void preview()}>Preview</button>
        <button type="button" class="btn primary" onClick={() => { setAnswer(''); setPanel('publish'); void save(); }}>Publish</button>
      </div>

      <Drawer open={panel !== null} close={() => setPanel(null)} title={{ constraints: 'Constraints', sources: 'Sources', check: 'Check draft', publish: errors.length ? 'Almost ready' : 'Ready to publish' }[panel ?? 'check']}>
        {panel === 'constraints' && (
          <>
            <p class="hint">These are things that can run out or change, such as money, time or trust. Add one here. Then open ‘More for this step’ to say how each choice changes it.</p>
            <Vars vars={doc.state} onChange={(next) => patch({ state: next })} />
          </>
        )}
        {panel === 'sources' && (
          <>
            <p class="hint">Add anything readers can check for themselves. To mention a source in your text, write [^1] for the first, [^2] for the second and so on.</p>
            <Sources list={doc.citations} onChange={(citations) => patch({ citations })} />
            <h3>Link step {index + 1} to another story here</h3>
            <Links junction={step} change={(j) => setStep(index, j)} />
          </>
        )}
        {(panel === 'check' || (panel === 'publish' && errors.length > 0)) && (
          <Checks issues={panel === 'publish' ? errors : issues} fix={fix} />
        )}
        {panel === 'publish' && !errors.length && (
          <>
            <p>A person reads every story before it goes live. We will put the answer in your Library. You can take your story back at any time.</p>
            <details class="fold">
              <summary>Add more details (optional)</summary>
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
            {answer && <p class="problems" role="alert">{answer}</p>}
            <p class="row">
              <button type="button" class="btn primary" onClick={() => void publish()}>Publish</button>
              <button type="button" class="quiet" onClick={() => setPanel(null)}>Keep writing</button>
            </p>
          </>
        )}
        <div hidden={panel !== 'check'} class="help">
          <h3>Ask for a second opinion</h3>
          <p class="hint">These AI tools ask questions about your draft. They never change your words. If you use one, we tell your readers.</p>
          <div ref={tools}></div>
          <StepHelp key={step.id} passage={() => known.current.id} enabled={data.ai.enabled} n={index + 1} junction={step} change={(j) => setStep(index, j)} />
        </div>
      </Drawer>
    </>
  );
}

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

function Checks({ issues, fix }: { issues: Issue[]; fix: (i: Issue) => void }) {
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const list = (items: Issue[]) => (
    <ul class="checks">{items.slice(0, 12).map((i) => <li><button type="button" onClick={() => fix(i)}><span>{i.message}</span><span class="go">Fix</span></button></li>)}</ul>
  );
  return (
    <>
      <p role="status">
        {errors.length ? `${errors.length === 1 ? 'One thing' : `${errors.length} things`} to finish before you can publish. Press one to go to it.` : 'Nothing is missing. Every path has an ending.'}
      </p>
      {errors.length > 0 && list(errors)}
      {errors.length > 12 && <p class="hint">There are {errors.length - 12} more. You will see them when you have fixed these.</p>}
      {warnings.length > 0 && (
        <>
          <h3>Worth checking</h3>
          <ul class="checks">{warnings.slice(0, 8).map((i) => <li><button type="button" onClick={() => fix(i)}><span>{i.message}</span><span class="go">Look</span></button></li>)}</ul>
        </>
      )}
    </>
  );
}

const Line = (p: { label: string; value: string; max: number; placeholder?: string; onChange: (v: string) => void }) => (
  <label>{p.label}<input value={p.value} maxLength={p.max} placeholder={p.placeholder} onInput={(e) => p.onChange(text(e))} /></label>
);

/** A box that grows with its text. `name` is for screen readers when the page does not show a label. */
function Area(p: { id?: string; label?: string; name?: string; hint?: string; class?: string; value: string; rows: number; max: number; placeholder?: string; oneLine?: boolean; onChange: (v: string) => void }) {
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
  return p.label ? <label>{p.label}{p.hint && <span class="hint"> {p.hint}</span>}{box}</label> : box;
}

interface StepProps {
  doc: PassageDoc;
  index: number;
  change: (j: JunctionDoc) => void;
  branch: (choice: number) => void;
  go: (id: string) => void;
  move: (by: number) => void;
  remove: () => void;
}
/** One step: what is happening, and what the reader could do about it. */
function StepCard(p: StepProps) {
  const j = p.doc.junctions[p.index]!;
  const ending = !j.choices.length;
  // Choices put away by ‘The story ends here’ come back if the author changes their mind.
  const set = useRef<Choice[]>([]);
  const toggle = () => {
    if (!ending) set.current = j.choices;
    p.change({ ...j, choices: ending ? (set.current.length ? set.current : [newChoice(), newChoice()]) : [] });
  };
  const words = countWords(j.body);
  const next = p.doc.junctions[p.index + 1];
  // Open to begin with only where there is already something inside.
  const [open] = useState(j.choices.some((c) => (!c.ending && c.outcome.trim() !== '') || c.effects.length > 0 || c.requires.length > 0));
  return (
    <section class="step-card" aria-label={`Step ${p.index + 1}`}>
      <Area id={`b-${j.id}`} class="situation" label={ending ? 'How does the story end?' : 'What is happening now?'} rows={ending ? 4 : 5} max={4000} value={j.body} onChange={(body) => p.change({ ...j, body })} />
      <div class="under">
        <span class="meta">{words > 0 && `${words} ${words === 1 ? 'word' : 'words'}${words > LIMITS.junctionWords.max ? '. Try to make it a little shorter.' : ''}`}</span>
        {(p.index > 0 || ending) && (
          <label class="check"><input type="checkbox" role="switch" checked={ending} onChange={toggle} /> <span>The story ends here</span></label>
        )}
      </div>

      {ending ? (
        <p class="hint">The story ends here, so readers have nothing to choose.</p>
      ) : (
        <div class="options">
          <h2>Choices</h2>
          <p class="hint">What could a person do now?</p>
          <ol>
            {j.choices.map((c, i) => (
              <ChoiceRow
                key={c.id}
                n={i + 1}
                choice={c}
                here={p.index}
                doc={p.doc}
                change={(x) => p.change({ ...j, choices: replaceAt(j.choices, i, x) })}
                remove={j.choices.length > 2 ? () => p.change({ ...j, choices: without(j.choices, i) }) : undefined}
                branch={() => p.branch(i)}
              />
            ))}
          </ol>
          {j.choices.length < LIMITS.choices.max && <button type="button" class="quiet" onClick={() => p.change({ ...j, choices: [...j.choices, newChoice()] })}>+ Add choice</button>}
        </div>
      )}

      <div class="step-foot">
        <details class="fold" open={open}>
          <summary>More for this step</summary>
          <div class="vars">
            <Line label="Name this step (optional)" value={j.title} max={120} placeholder="If empty, we use the first sentence" onChange={(title) => p.change({ ...j, title })} />
            {j.choices.map((c, i) => <ChoiceExtras key={c.id} n={i + 1} choice={c} doc={p.doc} change={(x) => p.change({ ...j, choices: replaceAt(j.choices, i, x) })} />)}
          </div>
          <p class="row">
            {p.index > 0 && <button type="button" class="quiet" onClick={() => p.move(-1)}>Move earlier</button>}
            {next && <button type="button" class="quiet" onClick={() => p.move(1)}>Move later</button>}
            {p.doc.junctions.length > 1 && <Confirm label="Remove this step" onConfirm={p.remove} />}
          </p>
        </details>
        {next && <button type="button" class="quiet onward-step" onClick={() => p.go(next.id)}>Go to step {p.index + 2}</button>}
      </div>
    </section>
  );
}

/** A two-step button, used instead of a browser dialog. */
function Confirm({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [asked, setAsked] = useState(false);
  return asked ? (
    <span class="row">
      <button type="button" class="btn danger" onClick={onConfirm}>Yes, remove it</button>
      <button type="button" class="quiet" onClick={() => setAsked(false)}>Keep it</button>
    </span>
  ) : (
    <button type="button" class="quiet" onClick={() => setAsked(true)}>{label}</button>
  );
}

function ChoiceRow(p: { n: number; choice: Choice; here: number; doc: PassageDoc; change: (c: Choice) => void; remove?: () => void; branch: () => void }) {
  const { choice: c, doc } = p;
  const put = (x: Partial<Choice>) => p.change({ ...c, ...x });
  const next = doc.junctions[p.here + 1];
  const others = doc.junctions.map((j, i) => ({ j, i })).filter(({ i }) => i !== p.here && i !== p.here + 1);
  return (
    <li>
      <fieldset>
        <legend class="sr">Choice {p.n}</legend>
        <span class="key" aria-hidden="true">{numbered(p.n)}</span>
        <input id={`c-${c.id}`} class="label" aria-label={`Choice ${p.n}`} value={c.label} maxLength={220} placeholder={p.n === 1 ? 'Wait for help' : p.n === 2 ? 'Go in alone' : 'Something else'} onInput={(e) => put({ label: text(e) })} />
        <label class="leads">Leads to
          <select
            id={`l-${c.id}`}
            value={c.ending ? '@end' : (c.next ?? '')}
            onChange={(e) => {
              const v = text(e);
              if (v === '@new') p.branch();
              else if (v === '@end') put({ ending: true, next: null });
              else put({ ending: false, next: v || null });
            }}
          >
            <option value="">Choose…</option>
            {next && <option value={next.id}>Next step (step {p.here + 2})</option>}
            {others.map(({ j, i }) => <option value={j.id}>Step {i + 1}{j.title && `: ${j.title}`}</option>)}
            {doc.junctions.length < LIMITS.junctions.max && <option value="@new">Create new step</option>}
            <option value="@end">End story here</option>
          </select>
        </label>
        {c.ending && <div class="wide"><Area id={`o-${c.id}`} label="How does it end?" rows={2} max={1600} value={c.outcome} onChange={(outcome) => put({ outcome })} /></div>}
        {p.remove && <button type="button" class="quiet wide" onClick={p.remove}>Remove choice {p.n}</button>}
      </fieldset>
    </li>
  );
}

/** What a choice says about the reader. It only feeds their private Instinct Profile. */
const LEAN_ASKS = [{ ask: 'Cautious or bold?', names: ['Cautious', 'Bold'] }, { ask: 'By the rules?', names: ['Follows the rules', 'Improvises'] }];

/** Everything else a choice can carry. Nobody needs it, so it waits under ‘More for this step’. */
function ChoiceExtras(p: { n: number; choice: Choice; doc: PassageDoc; change: (c: Choice) => void }) {
  const { choice: c, doc } = p;
  const put = (x: Partial<Choice>) => p.change({ ...c, ...x });
  const vars = doc.state;
  const lean = (pair: readonly Lean[]) => c.leans.find((l) => pair.includes(l)) ?? '';
  const setLean = (pair: readonly Lean[], to: string) => put({ leans: [...c.leans.filter((l) => !pair.includes(l)), ...pair.filter((l) => l === to)] });
  return (
    <fieldset class="var">
      <legend>Choice {p.n}{c.label && `: ${c.label}`}</legend>
      {!c.ending && <Area label="What happens straight away?" hint="Readers see this before the next step. You can leave it empty." rows={2} max={1600} value={c.outcome} onChange={(outcome) => put({ outcome })} />}
      {vars.length > 0 && (
        <>
          <Rules title="Changes" add="Change a constraint" items={c.effects} vars={vars} max={5} onChange={(effects) => put({ effects })}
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
        <label class="check"><input type="checkbox" checked={c.onRecord} onChange={(e) => put({ onRecord: e.currentTarget.checked })} /> <span>This is what really happened</span></label>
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
            <legend class="sr">{v.label || `Constraint ${i + 1}`}</legend>
            <Line label="What is it?" value={v.label} max={28} placeholder="Time left" onChange={(label) => put({ label })} />
            <div class="pair">
              <label>Kept as
                <select value={v.kind} onChange={(e) => { const kind = text(e) as StateVar['kind']; put({ kind, initial: blankValue[kind] }); }}>
                  <option value="number">A number</option>
                  <option value="text">Words</option>
                  <option value="flag">Yes or no</option>
                </select>
              </label>
              <label>Starts at<ValueInput v={v} value={v.initial} label={`Starts at, ${v.label || 'constraint'}`} onChange={(initial) => put({ initial })} /></label>
              {v.kind === 'number' && <Line label="Sign in front" value={v.prefix ?? ''} max={4} placeholder="£" onChange={(prefix) => put({ prefix })} />}
              {v.kind === 'number' && <Line label="Word after" value={v.suffix ?? ''} max={12} placeholder="hours" onChange={(suffix) => put({ suffix })} />}
            </div>
            <button type="button" class="quiet" onClick={() => onChange(without(vars, i))} aria-label={`Remove ${v.label || 'constraint'}`}>Remove</button>
          </fieldset>
        );
      })}
      {vars.length < LIMITS.stateVars && <button type="button" class="btn" onClick={add}>Add a constraint</button>}
    </div>
  );
}

/** Changes and conditions share an editor: a constraint, a relation and a value, all picked from lists. */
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
            <select aria-label="Constraint" value={r.key} onChange={(e) => p.onChange(replaceAt(p.items, i, p.blank(p.vars.find((x) => x.key === text(e))!)))}>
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
