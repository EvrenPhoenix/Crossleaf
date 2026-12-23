import { LIMITS } from '../config';
import type { Choice, Condition, Effect, JunctionDoc, StateVar } from './schema';

/**
 * The declarative state engine. Effects and conditions are plain data interpreted here;
 * nothing an author writes is ever evaluated as code.
 */
export type Value = number | string | boolean;
export type State = Record<string, Value>;

const clamp = (v: StateVar, n: number) => Math.min(v.max ?? Infinity, Math.max(v.min ?? -Infinity, n));
const round = (n: number) => Math.round(n * 100) / 100;

/** Coerces an initial value to its declared kind, so malformed drafts still render. */
export function initialState(vars: readonly StateVar[]): State {
  const state: State = {};
  for (const v of vars) {
    if (v.kind === 'number') state[v.key] = clamp(v, Number(v.initial) || 0);
    else if (v.kind === 'flag') state[v.key] = v.initial === true;
    else state[v.key] = String(v.initial);
  }
  return state;
}

export function applyEffects(vars: readonly StateVar[], state: State, effects: readonly Effect[]): State {
  const next = { ...state };
  for (const e of effects) {
    const v = vars.find((x) => x.key === e.key);
    if (!v) continue;
    if (v.kind === 'number' && typeof e.value === 'number') {
      const base = e.op === 'add' ? Number(next[v.key]) : 0;
      next[v.key] = clamp(v, round(base + e.value));
    } else if (v.kind === 'flag' && e.op === 'set' && typeof e.value === 'boolean') {
      next[v.key] = e.value;
    } else if (v.kind === 'text' && e.op === 'set') {
      next[v.key] = String(e.value);
    }
  }
  return next;
}

export function meets(state: State, c: Condition): boolean {
  if (!Object.hasOwn(state, c.key)) return false;
  const actual = state[c.key];
  switch (c.op) {
    case 'eq':
      return actual === c.value;
    case 'ne':
      return actual !== c.value;
    case 'gte':
      return typeof actual === 'number' && typeof c.value === 'number' && actual >= c.value;
    case 'lte':
      return typeof actual === 'number' && typeof c.value === 'number' && actual <= c.value;
  }
}

export const isOpen = (state: State, choice: Pick<Choice, 'requires'>) =>
  choice.requires.every((c) => meets(state, c));

export function formatValue(v: StateVar, value: Value | undefined): string {
  if (value === undefined) return '';
  if (v.kind === 'flag') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    const sign = value < 0 ? '−' : '';
    const gap = v.suffix && /^[a-z]/i.test(v.suffix) ? '\u00a0' : '';
    return `${sign}${v.prefix ?? ''}${Math.abs(value).toLocaleString('en-GB')}${gap}${v.suffix ?? ''}`;
  }
  return `${v.prefix ?? ''}${value}${v.suffix ?? ''}`;
}

/** Explains a locked choice in words, such as 'Needs Trust of at least 2'. */
export function describeCondition(vars: readonly StateVar[], c: Condition): string {
  const v = vars.find((x) => x.key === c.key);
  if (!v) return 'Not available';
  const wanted = formatValue(v, c.value);
  if (c.op === 'gte') return `Needs ${v.label} of at least ${wanted}`;
  if (c.op === 'lte') return `Needs ${v.label} of ${wanted} or less`;
  return c.op === 'eq' ? `Needs ${v.label}: ${wanted}` : `Closed when ${v.label} is ${wanted}`;
}

export interface Change {
  label: string;
  from: string;
  to: string;
}
export function diffState(vars: readonly StateVar[], before: State, after: State): Change[] {
  return vars
    .filter((v) => before[v.key] !== after[v.key])
    .map((v) => ({ label: v.label, from: formatValue(v, before[v.key]), to: formatValue(v, after[v.key]) }));
}

export interface Graph {
  state: StateVar[];
  start: string | null;
  junctions: JunctionDoc[];
}
export interface Step {
  junction: JunctionDoc;
  before: State;
  choice: Choice;
  after: State;
}
export interface Replay {
  steps: Step[];
  /** Where the reader now stands: a step still to be decided, or a closing step with no choices. Null after a choice that ends the story. */
  current: JunctionDoc | null;
  state: State;
  finished: boolean;
  /** The part of the requested path that is still valid. Shorter if the Passage has been edited since. */
  path: string[];
}

/** Rebuilds a walk from the list of choices taken. Stops quietly at the first step that no longer holds. */
/** The most steps a reader could still meet from here, counting this one. A story that loops counts each step once. */
export function stepsAhead(graph: Graph, from: string | null | undefined): number {
  const byId = new Map(graph.junctions.map((j) => [j.id, j]));
  const known = new Map<string, number>();
  const walk = (id: string | null | undefined): number => {
    const j = id ? byId.get(id) : undefined;
    if (!j) return 0;
    const seen = known.get(j.id);
    if (seen !== undefined) return seen;
    known.set(j.id, 0); // Stands while this step is being worked out, so that a loop ends here.
    const n = 1 + Math.max(0, ...j.choices.map((c) => (c.ending ? 0 : walk(c.next))));
    known.set(j.id, n);
    return n;
  };
  return walk(from);
}

export function replay(graph: Graph, path: readonly string[]): Replay {
  const byId = new Map(graph.junctions.map((j) => [j.id, j]));
  let current = (graph.start && byId.get(graph.start)) || graph.junctions[0] || null;
  let state = initialState(graph.state);
  let finished = false;
  const steps: Step[] = [];
  for (const choiceId of path.slice(0, LIMITS.pathSteps)) {
    if (!current) break;
    const choice = current.choices.find((c) => c.id === choiceId);
    if (!choice || !isOpen(state, choice)) break;
    const after = applyEffects(graph.state, state, choice.effects);
    steps.push({ junction: current, before: state, choice, after });
    state = after;
    const next = choice.next ? byId.get(choice.next) : undefined;
    if (choice.ending || !next) {
      current = null;
      finished = true;
      break;
    }
    current = next;
    finished = !next.choices.length;
  }
  return { steps, current, state, finished, path: steps.map((s) => s.choice.id) };
}

/** Compact public form of a path: the position of each choice taken, such as '2-1-3'. */
export const encodePath = (r: Replay) =>
  r.steps.map((s) => s.junction.choices.indexOf(s.choice) + 1).join('-');

export function decodePath(graph: Graph, code: string): Replay | null {
  if (!/^[1-4](-[1-4]){0,59}$/.test(code)) return null;
  const wanted = code.split('-').map(Number);
  const path: string[] = [];
  for (const n of wanted) {
    const here = replay(graph, path);
    const choice = here.current?.choices[n - 1];
    if (!choice) return null;
    path.push(choice.id);
  }
  const result = replay(graph, path);
  return result.path.length === wanted.length ? result : null;
}
