/** @jsxImportSource preact */
/**
 * The Passage composer: an outline on the left, one part at a time in the middle and notes on the right. Each choice
 * says where it leads. It saves as you type and runs the same validator as the server on every change.
 */
import { type ComponentChildren, render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { LIMITS } from '../src/config';
import { randomId } from '../src/lib/crypto';
import type { Choice, Citation, Condition, Disclosure, Effect, JunctionDoc, Link, PassageDoc, Stamp, StateVar } from '../src/lib/schema';
import { type Issue, junctionWords, validatePassage } from '../src/lib/validator';
import { tokenHeader } from './token';

interface Data {
  id: string;
  slug: string;
  status: string;
  aiFloor: Disclosure | null;
  doc: PassageDoc;
  pillars: Record<string, string>;
  ai: { enabled: boolean };
}
const DISCLOSURES: Disclosure[] = ['human-written', 'human-edited with AI assistance', 'translated with AI'];
const STAMPS: [Stamp, string][] = [
  ['DOCUMENTED', 'Rests on public records, with sources cited.'],
  ['LIVED REPORT', 'Your own experience. Leave out real names and anything that would identify someone.'],
  ['SCENARIO', 'A thought experiment, openly invented.'],
];
const newChoice = (): Choice => ({ id: `ch_${randomId()}`, label: '', outcome: '', next: null, ending: false, onRecord: false, effects: [], requires: [] });
const newJunction = (): JunctionDoc => ({ id: `jn_${randomId()}`, title: '', body: '', choices: [newChoice(), newChoice()], links: [] });
const replaceAt = <T,>(list: T[], i: number, item: T) => list.map((x, n) => (n === i ? item : x));
const without = <T,>(list: T[], i: number) => list.filter((_, n) => n !== i);
const text = (e: Event) => (e.currentTarget as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;

type Saved = { state: 'saved' | 'saving' | 'waiting' | 'failed'; note?: string };

function Composer({ data }: { data: Data }) {
  const [doc, setDoc] = useState(data.doc);
  const [open, setOpen] = useState(data.doc.domain ? (data.doc.junctions[0]?.id ?? 'about') : 'about');
  const [notes, setNotes] = useState(innerWidth >= 1280);
  const tools = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState<Saved>({ state: 'saved' });
  const [floor, setFloor] = useState(data.aiFloor);
  const [answer, setAnswer] = useState<string | null>(null);
  const latest = useRef(doc);
  const stored = useRef(JSON.stringify(data.doc));
  const timer = useRef<number>(undefined);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const issues = useMemo(() => validatePassage(doc), [doc]);

  const save = async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inFlight.current) await inFlight.current;
    const body = JSON.stringify(latest.current);
    if (body === stored.current) return true;
    setSaved({ state: 'saving' });
    inFlight.current = (async () => {
      try {
        const res = await fetch(`/api/passages/${data.id}`, { method: 'PUT', body, headers: { 'content-type': 'application/json', ...tokenHeader() } });
        const reply = (await res.json()) as { ok: boolean; message?: string };
        if (!reply.ok) {
          setSaved({ state: 'failed', note: reply.message });
          return false;
        }
        stored.current = body;
        setSaved({ state: 'saved' });
        return true;
      } catch {
        setSaved({ state: 'failed', note: 'Could not reach the site. Your work is still on this page.' });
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
    setAnswer(null);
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
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && innerWidth < 1280) setNotes(false);
    };
    // The AI tools are drawn by the server, so they work here exactly as they do everywhere else.
    tools.current?.append(document.getElementById('notes-tools')!);
    const leaving = (e: BeforeUnloadEvent) => {
      if (JSON.stringify(latest.current) !== stored.current) e.preventDefault();
    };
    document.addEventListener('cl:before-ai', beforeAi);
    document.addEventListener('cl:disclosure', disclosed);
    addEventListener('beforeunload', leaving);
    addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('cl:before-ai', beforeAi);
      document.removeEventListener('cl:disclosure', disclosed);
      removeEventListener('beforeunload', leaving);
      removeEventListener('keydown', escape);
    };
  }, []);

  const page = useRef<HTMLDivElement>(null);
  /** Opens a part of the Passage on the page in the middle, and takes the keyboard there with it. */
  const jump = (id: string) => {
    setOpen(id);
    if (innerWidth < 1280) setNotes(false);
    requestAnimationFrame(() => {
      page.current?.focus({ preventScroll: true });
      if (innerWidth < 960) page.current?.scrollIntoView({ block: 'start' });
      else scrollTo({ top: 0 });
    });
  };

  const submit = async () => {
    if (!(await save())) return;
    const res = await fetch(`/api/passages/${data.id}/submit`, { method: 'POST', headers: tokenHeader() });
    const reply = (await res.json()) as { ok: boolean; message?: string };
    if (reply.ok) location.reload();
    else setAnswer(reply.message ?? 'That did not work. Please try again.');
  };

  const setJunction = (i: number, j: JunctionDoc) => patch({ junctions: replaceAt(latest.current.junctions, i, j) });
  /** Adds a Junction and returns its ID, so a choice can point at it straight away. */
  const addJunction = (after: number, from?: { junction: number; choice: number }) => {
    const j = newJunction();
    let list = [...latest.current.junctions];
    if (from) {
      const parent = list[from.junction]!;
      list = replaceAt(list, from.junction, {
        ...parent,
        choices: replaceAt(parent.choices, from.choice, { ...parent.choices[from.choice]!, next: j.id, ending: false }),
      });
    }
    list.splice(after + 1, 0, j);
    patch({ junctions: list, start: latest.current.start ?? j.id });
    jump(j.id);
  };
  const move = (from: number, to: number) => {
    const list = [...latest.current.junctions];
    const [j] = list.splice(from, 1);
    list.splice(to, 0, j!);
    patch({ junctions: list });
  };
  const remove = (i: number) => {
    const gone = latest.current.junctions[i]!.id;
    const junctions = without(latest.current.junctions, i).map((j) => ({
      ...j,
      choices: j.choices.map((c) => (c.next === gone ? { ...c, next: null } : c)),
    }));
    patch({ junctions, start: latest.current.start === gone ? (junctions[0]?.id ?? null) : latest.current.start });
    jump(junctions[Math.max(0, i - 1)]?.id ?? 'about');
  };

  const errors = issues.filter((i) => i.level === 'error').length;
  const allowed = DISCLOSURES.filter((d) => DISCLOSURES.indexOf(d) >= (floor ? DISCLOSURES.indexOf(floor) : 0));
  const index = doc.junctions.findIndex((j) => j.id === open);
  const part = index < 0 && open !== 'constraints' && open !== 'sources' ? 'about' : open;
  const base = `/studio/passage/${data.id}`;
  const state = answer ?? { saved: 'All changes saved', saving: 'Saving…', waiting: 'Not saved yet', failed: saved.note ?? 'Not saved' }[saved.state];
  const row = (p: { id: string; name: string; note?: string | number }) => (
    <li>
      <button type="button" aria-current={part === p.id ? 'true' : undefined} onClick={() => jump(p.id)}>
        <span></span><span>{p.name}</span><span class="n">{p.note}</span>
      </button>
    </li>
  );
  return (
    <>
      <h1 class="sr">Compose a Passage</h1>
      <div class="toolbar four" role="group" aria-label="Actions">
        <p class="what"><strong>{doc.title || 'Untitled Passage'}</strong><span class="meta" role="status">{state}</span></p>
        <button type="button" class="btn" aria-expanded={notes} aria-controls="notes" onClick={() => setNotes(!notes)}>Notes{errors > 0 && <span class="n">{errors}</span>}</button>
        <button type="button" class="btn" onClick={() => void save()}>Save draft</button>
        <a class="btn" href={`/p/${data.slug}`} target="_blank" onClick={() => void save()}>Preview</a>
        <details class="drop" data-menu>
          <summary class="btn">Export</summary>
          <div><a href={`${base}/export.md`} download>As Markdown</a><a href={`${base}/export.json`} download>As JSON</a></div>
        </details>
        <button type="button" class="btn primary" disabled={errors > 0} title={errors ? 'The Notes list what to fix first' : undefined} onClick={submit}>Submit for review</button>
      </div>
      <div class={`panes${notes ? ' with-notes' : ''}`}>
        <nav class="outline" aria-label="Parts of this Passage">
          <ol class="parts">
            {row({ id: 'about', name: 'About this Passage' })}
            {row({ id: 'constraints', name: 'Constraints', note: doc.state.length || undefined })}
            {row({ id: 'sources', name: 'Sources', note: doc.citations.length || undefined })}
          </ol>
          <h2>Junctions <span class="n">{doc.junctions.length} of {LIMITS.junctions.min} to {LIMITS.junctions.max}</span></h2>
          <Outline doc={doc} issues={issues} current={part} pick={jump} move={move} />
          {doc.junctions.length < LIMITS.junctions.max && <button type="button" class="btn" onClick={() => addJunction(doc.junctions.length - 1)}>Add a Junction</button>}
        </nav>

        <div class="sheet-page" ref={page} tabIndex={-1} key={part}>
          {part === 'about' && (
            <>
              <input class="title" aria-label="Title" value={doc.title} maxLength={120} placeholder="Title" onInput={(e) => patch({ title: text(e) })} />
              <Area label="Standfirst" hint="A sentence or two that makes someone want to begin." rows={2} max={400} value={doc.standfirst} onChange={(standfirst) => patch({ standfirst })} />
              <div class="pair">
                <label>Subject
                  <select value={doc.pillar} onChange={(e) => patch({ pillar: text(e) as PassageDoc['pillar'] })}>
                    {Object.entries(data.pillars).map(([id, name]) => <option value={id}>{name}</option>)}
                  </select>
                </label>
                <Line label="Field or trade" value={doc.domain} max={60} placeholder="Water leakage" onChange={(domain) => patch({ domain })} />
                <Line label="When and where" value={doc.setting} max={80} placeholder="A market town, February" onChange={(setting) => patch({ setting })} />
                <label>AI disclosure
                  <select value={doc.aiDisclosure} onChange={(e) => patch({ aiDisclosure: text(e) as Disclosure })}>
                    {allowed.map((d) => <option>{d}</option>)}
                  </select>
                </label>
              </div>
              <fieldset>
                <legend>Stamp</legend>
                {STAMPS.map(([s, meaning]) => (
                  <label class="check">
                    <input type="radio" name="stamp" checked={doc.stamp === s} onChange={() => patch({ stamp: s })} />
                    <span><strong>{s}.</strong> {meaning}</span>
                  </label>
                ))}
              </fieldset>
            </>
          )}
          {part === 'constraints' && (
            <>
              <h2>Constraints</h2>
              <p class="hint">Optional. Up to {LIMITS.stateVars} things the reader has to weigh, such as cash, trust or hours left. Choices can change them.</p>
              <Vars vars={doc.state} onChange={(state) => patch({ state })} />
            </>
          )}
          {part === 'sources' && (
            <>
              <h2>Sources</h2>
              <p class="hint">Cite them in the text as [^1], [^2] and so on. DOCUMENTED Passages need at least one.</p>
              <Sources list={doc.citations} onChange={(citations) => patch({ citations })} />
            </>
          )}
          {index >= 0 && (
            <JunctionEditor
              passage={data.id}
              ai={data.ai.enabled}
              doc={doc}
              index={index}
              change={(next) => setJunction(index, next)}
              begin={() => patch({ start: open })}
              move={(by) => move(index, index + by)}
              remove={() => remove(index)}
              branch={(choice) => addJunction(index, { junction: index, choice })}
            />
          )}
        </div>

        <aside class="notes" id="notes" aria-labelledby="notes-title">
          <div class="notes-head">
            <h2 id="notes-title">Notes</h2>
            <button type="button" class="quiet" onClick={() => setNotes(false)}>Close</button>
          </div>
          <Checks issues={issues} jump={jump} />
          <p class="hint">The AI tools ask questions and never rewrite your words. Any that works on your text sets the AI disclosure for you.</p>
          <div ref={tools}></div>
        </aside>
      </div>
    </>
  );
}

/** The Junctions as a flat list, sorted by dragging here or with the buttons in the editor. */
function Outline(p: { doc: PassageDoc; issues: Issue[]; current: string; pick: (id: string) => void; move: (from: number, to: number) => void }) {
  const [held, setHeld] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const drop = () => {
    if (held !== null && over !== null && held !== over) p.move(held, over);
    setHeld(null);
    setOver(null);
  };
  return (
    <ol class="cards">
      {p.doc.junctions.map((j, i) => {
        const bad = p.issues.some((x) => x.level === 'error' && x.junctionId === j.id);
        return (
          <li
            key={j.id}
            class={`${bad ? 'bad' : ''}${over === i && held !== i ? ' over' : ''}`}
            draggable
            onDragStart={() => setHeld(i)}
            onDragOver={(e) => { e.preventDefault(); setOver(i); }}
            onDrop={(e) => { e.preventDefault(); drop(); }}
            onDragEnd={() => { setHeld(null); setOver(null); }}
          >
            <button type="button" aria-current={p.current === j.id ? 'true' : undefined} onClick={() => p.pick(j.id)}>
              <span class="n">{i + 1}</span>
              <span>{j.title || 'Untitled'}{p.doc.start === j.id && <span class="meta"> Opens here</span>}</span>
              {bad ? <span class="flag">To fix</span> : <span class="n">{junctionWords(j)}<span class="sr"> words</span></span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Checks({ issues, jump }: { issues: Issue[]; jump: (id: string) => void }) {
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const summary = errors.length ? `${errors.length} to fix before you can submit.` : warnings.length ? `Ready to submit. ${warnings.length} worth a look.` : 'Ready to submit. Every path reaches an ending.';
  return (
    <>
      <p role="status">{summary}</p>
      <ul class="checks">
        {[...errors, ...warnings].slice(0, 14).map((i) => (
          <li class={i.level}>{i.junctionId ? <button type="button" class="quiet" onClick={() => jump(i.junctionId!)}>{i.message}</button> : i.message}</li>
        ))}
      </ul>
      {issues.length > 14 && <p class="hint">And {issues.length - 14} more, which will show as you clear these.</p>}
    </>
  );
}

const Line = (p: { label: string; value: string; max: number; placeholder?: string; onChange: (v: string) => void }) => (
  <label>{p.label}<input value={p.value} maxLength={p.max} placeholder={p.placeholder} onInput={(e) => p.onChange(text(e))} /></label>
);
function Area(p: { label: string; hint?: string; value: string; rows: number; max: number; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = ref.current!;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [p.value]);
  return (
    <label>{p.label}{p.hint && <span class="hint"> {p.hint}</span>}
      <textarea ref={ref} rows={p.rows} maxLength={p.max} value={p.value} onInput={(e) => p.onChange(text(e))} />
    </label>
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
        const set = (p: Partial<StateVar>) => onChange(replaceAt(vars, i, { ...v, ...p }));
        return (
          <div class="row" key={v.key}>
            <Line label="Name" value={v.label} max={28} placeholder="Time left" onChange={(label) => set({ label })} />
            <label>Kind
              <select value={v.kind} onChange={(e) => { const kind = text(e) as StateVar['kind']; set({ kind, initial: blankValue[kind] }); }}>
                <option value="number">Number</option>
                <option value="text">Words</option>
                <option value="flag">Yes or no</option>
              </select>
            </label>
            <label>Starts at<ValueInput v={v} value={v.initial} label={`Starts at, ${v.label || 'constraint'}`} onChange={(initial) => set({ initial })} /></label>
            {v.kind === 'number' && <Line label="Before" value={v.prefix ?? ''} max={4} placeholder="£" onChange={(prefix) => set({ prefix })} />}
            {v.kind === 'number' && <Line label="After" value={v.suffix ?? ''} max={12} placeholder="hours" onChange={(suffix) => set({ suffix })} />}
            <button type="button" class="quiet" onClick={() => onChange(without(vars, i))} aria-label={`Remove ${v.label || 'constraint'}`}>Remove</button>
          </div>
        );
      })}
      {vars.length < LIMITS.stateVars && <button type="button" class="btn" onClick={add}>Add a constraint</button>}
    </div>
  );
}

interface EditorProps {
  passage: string;
  ai: boolean;
  doc: PassageDoc;
  index: number;
  change: (j: JunctionDoc) => void;
  begin: () => void;
  move: (by: number) => void;
  remove: () => void;
  branch: (choice: number) => void;
}
function JunctionEditor(p: EditorProps) {
  const j = p.doc.junctions[p.index]!;
  const words = junctionWords(j);
  const setChoice = (i: number, c: Choice) => p.change({ ...j, choices: replaceAt(j.choices, i, c) });
  return (
    <>
      <input class="title" aria-label="Title of this Junction" value={j.title} maxLength={120} placeholder="Title of this Junction" onInput={(e) => p.change({ ...j, title: text(e) })} />
      <Area label="The situation" hint={`${words} words including choices. Aim for ${LIMITS.junctionWords.min} to ${LIMITS.junctionWords.max}.`} rows={9} max={4000} value={j.body} onChange={(body) => p.change({ ...j, body })} />
      <div>
        {j.choices.map((c, i) => (
          <ChoiceEditor key={c.id} n={i + 1} choice={c} here={j.id} doc={p.doc} change={(next) => setChoice(i, next)} remove={() => p.change({ ...j, choices: without(j.choices, i) })} branch={() => p.branch(i)} />
        ))}
        {j.choices.length < LIMITS.choices.max && <button type="button" class="btn" onClick={() => p.change({ ...j, choices: [...j.choices, newChoice()] })}>Add a choice</button>}
      </div>
      <div>
        <div><Links junction={j} change={p.change} /></div>
        <div><JunctionAi passage={p.passage} enabled={p.ai} junction={j} change={p.change} /></div>
      </div>
      <div class="row">
        {p.doc.start !== j.id && <button type="button" class="quiet" onClick={p.begin}>Open the Passage here</button>}
        {p.index > 0 && <button type="button" class="quiet" onClick={() => p.move(-1)}>Move up</button>}
        {p.index < p.doc.junctions.length - 1 && <button type="button" class="quiet" onClick={() => p.move(1)}>Move down</button>}
        <Confirm label="Remove this Junction" onConfirm={p.remove} />
      </div>
    </>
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

function ChoiceEditor(p: { n: number; choice: Choice; here: string; doc: PassageDoc; change: (c: Choice) => void; remove: () => void; branch: () => void }) {
  const { choice: c, doc } = p;
  const set = (x: Partial<Choice>) => p.change({ ...c, ...x });
  const route = c.ending ? '@end' : (c.next ?? '');
  const vars = doc.state;
  return (
    <fieldset class="option">
      <legend class="sr">Choice {p.n}</legend>
      <Line label={`Choice ${p.n}`} value={c.label} max={220} onChange={(label) => set({ label })} />
      <Area label="What happens next" rows={3} max={1600} value={c.outcome} onChange={(outcome) => set({ outcome })} />
      <label>Leads to
        <select
          value={route}
          onChange={(e) => {
            const v = text(e);
            if (v === '@new') p.branch();
            else if (v === '@end') set({ ending: true, next: null });
            else set({ ending: false, next: v || null });
          }}
        >
          <option value="">Choose where this goes</option>
          {doc.junctions.map((j, i) => <option value={j.id}>{i + 1}. {j.title || 'Untitled'}{j.id === p.here ? ' (this one)' : ''}</option>)}
          {doc.junctions.length < LIMITS.junctions.max && <option value="@new">A new Junction</option>}
          <option value="@end">The end of the Passage</option>
        </select>
      </label>
      {vars.length > 0 && (
        <>
          <Rules title="Changes" items={c.effects} vars={vars} max={5} onChange={(effects) => set({ effects })}
            blank={(v): Effect => ({ key: v.key, op: v.kind === 'number' ? 'add' : 'set', value: blankValue[v.kind] })}
            ops={(v) => (v.kind === 'number' ? [['add', 'changes by'], ['set', 'becomes']] : [['set', 'becomes']])} />
          <Rules title="Only open if" items={c.requires} vars={vars} max={3} onChange={(requires) => set({ requires })}
            blank={(v): Condition => ({ key: v.key, op: v.kind === 'number' ? 'gte' : 'eq', value: blankValue[v.kind] })}
            ops={(v) => (v.kind === 'number' ? [['gte', 'is at least'], ['lte', 'is at most'], ['eq', 'is exactly']] : [['eq', 'is'], ['ne', 'is not']])} />
        </>
      )}
      {doc.stamp === 'DOCUMENTED' && (
        <label class="check"><input type="checkbox" checked={c.onRecord} onChange={(e) => set({ onRecord: e.currentTarget.checked })} /> This is what was really done</label>
      )}
      <button type="button" class="quiet" onClick={p.remove}>Remove choice {p.n}</button>
    </fieldset>
  );
}

/** Effects and conditions share an editor: a constraint, a relation and a value, all picked from lists. */
function Rules<T extends Effect | Condition>(p: {
  title: string;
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
        const set = (x: object) => p.onChange(replaceAt(p.items, i, { ...r, ...x } as T));
        return (
          <div class="row">
            <span class="meta">{p.title}</span>
            <select aria-label="Constraint" value={r.key} onChange={(e) => p.onChange(replaceAt(p.items, i, p.blank(p.vars.find((x) => x.key === text(e))!)))}>
              {p.vars.map((x) => <option value={x.key}>{x.label || 'Unnamed'}</option>)}
            </select>
            <select aria-label="Relation" value={r.op} onChange={(e) => set({ op: text(e) })}>
              {p.ops(v).map(([op, label]) => <option value={op}>{label}</option>)}
            </select>
            <ValueInput v={v} value={r.value} label="Value" onChange={(value) => set({ value })} />
            <button type="button" class="quiet" aria-label={`Remove: ${p.title} ${v.label}`} onClick={() => p.onChange(without(p.items, i))}>Remove</button>
          </div>
        );
      })}
      {p.items.length < p.max && <div><button type="button" class="quiet" onClick={() => p.onChange([...p.items, p.blank(p.vars[0]!)])}>{p.title === 'Changes' ? 'Change a constraint' : 'Add a condition'}</button></div>}
    </div>
  );
}

function Sources({ list, onChange }: { list: Citation[]; onChange: (c: Citation[]) => void }) {
  return (
    <>
      {list.map((c, i) => {
        const set = (x: Partial<Citation>) => onChange(replaceAt(list, i, { ...c, ...x }));
        return (
          <fieldset class="option">
            <legend class="n">[^{i + 1}]</legend>
            <Line label="Title" value={c.title} max={240} onChange={(title) => set({ title })} />
            <div class="pair">
              <Line label="Publisher or archive" value={c.publisher} max={120} onChange={(publisher) => set({ publisher })} />
              <Line label="Date" value={c.date} max={40} placeholder="8 September 1854" onChange={(date) => set({ date })} />
            </div>
            <Line label="Web address" value={c.url} max={500} placeholder="https://" onChange={(url) => set({ url: url.trim() })} />
            <button type="button" class="quiet" onClick={() => onChange(without(list, i))}>Remove source {i + 1}</button>
          </fieldset>
        );
      })}
      {list.length < 30 && <button type="button" class="btn" onClick={() => onChange([...list, { title: '', publisher: '', url: '', date: '' }])}>Add a source</button>}
    </>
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
  const add = (f: { id: string; title: string }, type: Link['type'] = 'REFERENCES') => {
    change({ ...j, links: [...j.links, { to: f.id, type, title: f.title }] });
    setQ('');
  };
  return (
    <details class="fold" open={j.links.length > 0}>
      <summary>Links to other Junctions</summary>
      {j.links.map((l, i) => (
        <div class="row">
          <select aria-label="Kind of link" value={l.type} onChange={(e) => change({ ...j, links: replaceAt(j.links, i, { ...l, type: text(e) as Link['type'] }) })}>
            <option value="REFERENCES">Refers to</option>
            <option value="CONTRADICTS">Contradicts</option>
          </select>
          <span>{l.title || l.to}</span>
          <button type="button" class="quiet" onClick={() => change({ ...j, links: without(j.links, i) })}>Remove</button>
        </div>
      ))}
      {j.links.length < 3 && (
        <>
          <Line label="Find a published Junction" value={q} max={80} onChange={setQ} />
          {found.length > 0 && <ul class="results">{found.map((f) => <li><button type="button" onClick={() => add(f)}>{f.title} <span class="meta">{f.context}</span></button></li>)}</ul>}
        </>
      )}
    </details>
  );
}

const DORMANT = 'AI tools inactive — add NVIDIA_API_KEY or AI_API_KEY to activate';
function JunctionAi({ passage, enabled, junction: j, change }: { passage: string; enabled: boolean; junction: JunctionDoc; change: (j: JunctionDoc) => void }) {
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
      const res = await fetch(`/api/ai/${tool}`, { method: 'POST', body: new URLSearchParams({ passage, junction: j.id }), headers: { accept: 'application/json', ...tokenHeader() } });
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
    await fetch(`/api/passages/${passage}/translated`, { method: 'POST', headers: tokenHeader() });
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
      <summary>Translate or connect, with AI{!enabled && ' (inactive)'}</summary>
      <p>Drafts a British English version for you to correct, or looks for entries elsewhere that turn on the same decision.</p>
      <div class="row">
        <button type="button" class="btn" disabled={!enabled || busy} onClick={() => ask<NonNullable<typeof draft>>('translate', setDraft)}>Draft a translation</button>
        <button type="button" class="btn" disabled={!enabled || busy} onClick={() => ask<{ suggestions: typeof links }>('crosslinks', (r) => { setLinks(r.suggestions); if (!r.suggestions.length) setNote('Nothing close enough yet.'); })}>Find connections</button>
        {!enabled && <span class="hint">{DORMANT}</span>}
        <span class="hint" role="status">{busy ? 'Reading…' : note}</span>
      </div>
      {links.map((l) => (
        <Suggestion title={l.title} tag={l.type} text={l.reason}>
          {l.type !== 'FORKS_INTO' && j.links.length < 3 && !j.links.some((x) => x.to === l.id) && (
            <button type="button" class="quiet" onClick={() => change({ ...j, links: [...j.links, { to: l.id, type: l.type as Link['type'], title: l.title }] })}>Add this link</button>
          )}
        </Suggestion>
      ))}
      {draft && (
        <div class="ai-result">
          <p class="meta">AI-generated draft from {draft.sourceLanguage}. Read it against your original before you use it.</p>
          <p><strong>{draft.title}</strong></p>
          <p>{draft.body}</p>
          <ul>{draft.choices.map((c) => <li>{c.label}. {c.outcome}</li>)}</ul>
          {draft.notes.length > 0 && <p>To check: {draft.notes.join('; ')}</p>}
          <div class="row"><button type="button" class="btn" onClick={apply}>Use this translation</button><button type="button" class="quiet" onClick={() => setDraft(null)}>Discard</button></div>
        </div>
      )}
    </details>
  );
}
const Suggestion = (p: { title: string; tag: string; text: string; children: ComponentChildren }) => (
  <div class="ai-result"><p class="meta">AI suggestion, {p.tag}</p><p><strong>{p.title}</strong></p><p>{p.text}</p>{p.children}</div>
);

// Last, so that everything above is ready before the first render.
const root = document.querySelector<HTMLElement>('[data-composer]');
const source = document.getElementById('composer-data');
if (root && source) {
  root.replaceChildren();
  render(<Composer data={JSON.parse(source.textContent!) as Data} />, root);
}
