import { describe, expect, it } from 'vitest';
import { listeningStick } from '../seed/content/listening-stick';
import { applyEffects, decodePath, describeCondition, diffState, encodePath, formatValue, initialState, isOpen, meets, replay, stepsAhead } from '../src/lib/engine';
import { type PassageDoc, type StateVar, stateVarSchema } from '../src/lib/schema';

const vars: StateVar[] = [
  { key: 'cash', label: 'Cash', kind: 'number', initial: 1200, prefix: '£', min: 0 },
  { key: 'trust', label: 'Trust', kind: 'number', initial: 3, max: 5 },
  { key: 'pump', label: 'Pump', kind: 'text', initial: 'In use' },
  { key: 'told', label: 'Told', kind: 'flag', initial: false },
];

describe('state engine', () => {
  it('adds, sets and clamps without changing its input', () => {
    const before = initialState(vars);
    const after = applyEffects(vars, before, [
      { key: 'cash', op: 'add', value: -5000 },
      { key: 'trust', op: 'add', value: 9 },
      { key: 'pump', op: 'set', value: 'Handle off' },
      { key: 'told', op: 'set', value: true },
    ]);
    expect(after).toEqual({ cash: 0, trust: 5, pump: 'Handle off', told: true });
    expect(before).toEqual({ cash: 1200, trust: 3, pump: 'In use', told: false });
  });
  it('ignores effects of the wrong kind or on unknown keys', () => {
    const s = initialState(vars);
    expect(applyEffects(vars, s, [
      { key: 'cash', op: 'add', value: 'process.exit()' },
      { key: '__proto__', op: 'set', value: 'x' },
      { key: 'told', op: 'add', value: 1 },
    ])).toEqual(s);
  });
  it('avoids floating-point dust', () => {
    const v: StateVar[] = [{ key: 'x', label: 'X', kind: 'number', initial: 0.1 }];
    expect(applyEffects(v, { x: 0.1 }, [{ key: 'x', op: 'add', value: 0.2 }])).toEqual({ x: 0.3 });
  });
  it('compares only like with like', () => {
    const s = initialState(vars);
    expect(meets(s, { key: 'trust', op: 'gte', value: 3 })).toBe(true);
    expect(meets(s, { key: 'trust', op: 'lte', value: 2 })).toBe(false);
    expect(meets(s, { key: 'pump', op: 'gte', value: 1 })).toBe(false);
    expect(meets(s, { key: 'constructor', op: 'ne', value: 1 })).toBe(false);
    expect(isOpen(s, { requires: [{ key: 'told', op: 'eq', value: false }, { key: 'pump', op: 'ne', value: 'Gone' }] })).toBe(true);
  });
  it('formats values and conditions in British style', () => {
    expect(formatValue(vars[0]!, 1200)).toBe('£1,200');
    expect(formatValue(vars[0]!, -5)).toBe('−£5');
    expect(formatValue({ key: 'h', label: 'H', kind: 'number', initial: 1, suffix: 'hours' }, 4)).toBe('4\u00a0hours');
    expect(formatValue(vars[3]!, true)).toBe('Yes');
    expect(describeCondition(vars, { key: 'trust', op: 'gte', value: 4 })).toBe('Needs Trust of at least 4');
  });
  it('reports only what changed', () => {
    const s = initialState(vars);
    expect(diffState(vars, s, { ...s, trust: 2 })).toEqual([{ label: 'Trust', from: '3', to: '2' }]);
  });
  it('rejects a constraint key that is not a plain identifier', () => {
    expect(stateVarSchema.safeParse({ ...vars[0], key: 'a.b' }).success).toBe(false);
    expect(stateVarSchema.safeParse({ ...vars[0], key: '__proto__' }).success).toBe(false);
  });
});

describe('replay', () => {
  const { doc } = listeningStick;
  it('walks a path, carries state and finishes', () => {
    const r = replay(doc, ['ls-1-a', 'ls-2-a', 'ls-3-c', 'ls-5-b', 'ls-6-b']);
    expect(r.finished).toBe(true);
    expect(r.current).toBeNull();
    expect(r.state).toMatchObject({ hours: 0, loss: 1, digs: 2, street: 4 });
  });
  it('finishes on a closing step, which has nothing to choose', () => {
    const doc = structuredClone(listeningStick.doc) as PassageDoc;
    const first = doc.junctions.find((j) => j.id === doc.start)!;
    const c = first.choices.find((x) => x.next && !x.requires.length)!;
    doc.junctions.find((j) => j.id === c.next)!.choices = [];
    const r = replay(doc, [c.id]);
    expect(r.finished).toBe(true);
    expect(r.current?.id).toBe(c.next);
  });
  it('stops at a choice that is closed', () => {
    // Walking the whole district leaves two hours, and the test holes need three.
    const r = replay(doc, ['ls-1-b', 'ls-3-c']);
    expect(r.path).toEqual(['ls-1-b']);
    expect(r.current?.id).toBe('ls-3');
  });
  it('stops quietly at a choice that no longer exists', () => {
    expect(replay(doc, ['ls-1-a', 'gone', 'ls-3-a']).path).toEqual(['ls-1-a']);
  });
  it('counts the longest way still to go, and is not caught by a loop', () => {
    expect(stepsAhead(doc, doc.start)).toBe(6);
    expect(stepsAhead(doc, 'ls-6')).toBe(1);
    expect(stepsAhead(doc, null)).toBe(0);
    const loop = structuredClone(doc);
    loop.junctions[5]!.choices[0]!.next = 'ls-1';
    loop.junctions[5]!.choices[0]!.ending = false;
    expect(stepsAhead(loop, loop.start)).toBe(6);
  });
  it('round-trips a path through its public code', () => {
    const r = replay(doc, ['ls-1-a', 'ls-2-b', 'ls-3-b']);
    expect(encodePath(r)).toBe('1-2-2');
    expect(decodePath(doc, '1-2-2')?.path).toEqual(r.path);
    expect(decodePath(doc, '9-9')).toBeNull();
    expect(decodePath(doc, '1;drop')).toBeNull();
  });
});
