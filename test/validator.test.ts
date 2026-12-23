import { describe, expect, it } from 'vitest';
import { forks, passages } from '../seed/content/index';
import { replay } from '../src/lib/engine';
import { type PassageDoc, passageDocSchema } from '../src/lib/schema';
import { hasErrors, junctionWords, validateFork, validatePassage } from '../src/lib/validator';
import { samplePassage } from './helpers';

const broken = (change: (d: PassageDoc) => void) => {
  const d = structuredClone(samplePassage('v'));
  change(d);
  return validatePassage(d).map((i) => i.code);
};

describe('Dead-End & Loop Validator', () => {
  it('accepts a sound Passage', () => expect(validatePassage(samplePassage('v'))).toEqual([]));
  it('finds a choice that goes nowhere', () => expect(broken((d) => (d.junctions[1]!.choices[0]!.next = null))).toContain('dead-end'));
  it('finds a target that has been removed', () => expect(broken((d) => (d.junctions[1]!.choices[0]!.next = 'jn_gone'))).toContain('missing-target'));
  it('finds a Junction nobody can reach', () => {
    expect(broken((d) => d.junctions[1]!.choices.forEach((c) => (c.next = d.junctions[3]!.id)))).toContain('unreachable');
  });
  it('finds a trap: a loop with no way to an ending', () => {
    const codes = broken((d) => d.junctions[3]!.choices.forEach((c) => Object.assign(c, { ending: false, next: d.junctions[2]!.id })));
    expect(codes).toEqual(expect.arrayContaining(['no-ending']));
    const partial = broken((d) => {
      d.junctions[0]!.choices[1]!.ending = true;
      d.junctions[3]!.choices.forEach((c) => Object.assign(c, { ending: false, next: d.junctions[2]!.id }));
    });
    expect(partial).toContain('trap');
  });
  it('warns of a loop that can be left, without forbidding it', () => {
    const d = samplePassage('v');
    d.junctions[2]!.choices[0]!.next = d.junctions[1]!.id;
    const issues = validatePassage(d);
    expect(issues.map((i) => i.code)).toEqual(['loop']);
    expect(hasErrors(issues)).toBe(false);
  });
  it('refuses a choice that returns to the same place with nothing changed', () => {
    expect(broken((d) => Object.assign(d.junctions[1]!.choices[0]!, { next: d.junctions[1]!.id, effects: [] }))).toContain('self-loop');
  });
  it('refuses a Junction where every choice could be locked', () => {
    expect(broken((d) => d.junctions[0]!.choices.forEach((c) => (c.requires = [{ key: 'tea', op: 'gte', value: 1 }])))).toContain('all-locked');
  });
  it('checks constraints, choice counts, length and citations', () => {
    expect(broken((d) => (d.junctions[0]!.choices[0]!.effects = [{ key: 'gin', op: 'add', value: 1 }]))).toContain('unknown-state');
    expect(broken((d) => (d.junctions[0]!.choices[0]!.effects = [{ key: 'tea', op: 'set', value: 'none' }]))).toContain('state-kind');
    expect(broken((d) => d.junctions[0]!.choices.pop())).toContain('choice-count');
    expect(broken((d) => (d.junctions[0]!.body = 'Too short.'))).toContain('length');
    expect(broken((d) => (d.junctions[0]!.body += ' [^3]'))).toContain('citation-missing');
    expect(broken((d) => (d.stamp = 'DOCUMENTED'))).toContain('no-sources');
    expect(broken((d) => d.junctions.splice(0, 2))).toContain('junction-count');
  });
  it('takes a step with no choices as an ending, except the first', () => {
    const d = samplePassage('v');
    d.junctions[3]!.choices = [];
    expect(hasErrors(validatePassage(d))).toBe(false);
    expect(broken((x) => (x.junctions[0]!.choices = []))).toContain('start-ending');
  });
  it('asks only for what a beginner needs to write', () => {
    // No topic, no setting, no step names and nothing said between one step and the next.
    const d = samplePassage('v');
    Object.assign(d, { domain: '', setting: '', state: [] });
    for (const j of d.junctions) {
      j.title = '';
      for (const c of j.choices) Object.assign(c, { effects: [], requires: [], outcome: c.ending ? c.outcome : '' });
    }
    expect(hasErrors(validatePassage(d))).toBe(false);
    expect(broken((x) => (x.junctions[3]!.choices[0]!.outcome = ''))).toContain('choice-outcome');
  });
  it('explains itself in everyday words, naming the step and the choice', () => {
    const d = samplePassage('v');
    d.junctions[2]!.choices[1]!.next = null;
    d.junctions[2]!.choices[1]!.ending = false;
    expect(validatePassage(d).map((i) => i.message)).toContain('Choice 2 in Step 3 does not lead anywhere yet.');
    const blank = samplePassage('v');
    for (const c of blank.junctions[2]!.choices) Object.assign(c, { label: '', next: null, ending: false });
    const about = validatePassage(blank).filter((i) => i.junctionId === blank.junctions[2]!.id && i.level === 'error');
    expect(about.map((i) => i.message)).toEqual(['Step 3 has no choices yet. Add two, or say that the story ends here.']);
  });
  it('reminds LIVED REPORT authors about privacy and spots contact details', () => {
    expect(broken((d) => (d.stamp = 'LIVED REPORT'))).toContain('privacy-reminder');
    expect(broken((d) => (d.junctions[0]!.body += ' Ring me on 07700 900123.'))).toContain('privacy');
  });
  it('rejects oversized documents at the schema', () => {
    const d = samplePassage('v') as unknown as { state: unknown[] };
    d.state = Array.from({ length: 6 }, (_, i) => ({ key: `k${i}`, label: 'x', kind: 'number', initial: 0 }));
    expect(passageDocSchema.safeParse(d).success).toBe(false);
  });
});

describe('seed content', () => {
  it.each(passages.map((p) => [p.doc.title, p] as const))('%s is complete and sound', (_, p) => {
    expect(passageDocSchema.safeParse(p.doc).success).toBe(true);
    expect(validatePassage(p.doc)).toEqual([]);
    expect(p.doc.junctions.length).toBeGreaterThanOrEqual(5);
    for (const j of p.doc.junctions) {
      expect(junctionWords(j)).toBeGreaterThanOrEqual(120);
      expect(junctionWords(j)).toBeLessThanOrEqual(250);
      for (const c of j.choices) expect(p.splits[c.id]).toBeGreaterThan(0);
    }
  });
  it.each(passages.map((p) => [p.doc.title, p] as const))('every route through %s reaches an ending', (_, p) => {
    let endings = 0;
    const walk = (path: string[]) => {
      const r = replay(p.doc, path);
      expect(r.path).toEqual(path);
      if (r.finished) return void endings++;
      const open = r.current!.choices.filter((c) => replay(p.doc, [...path, c.id]).path.length === path.length + 1);
      expect(open.length).toBeGreaterThanOrEqual(2);
      for (const c of open) walk([...path, c.id]);
    };
    walk([]);
    expect(endings).toBeGreaterThan(20);
  });
  it('has sound Forks of all three stamps, joined to things that exist', () => {
    const ids = new Set([...passages.flatMap((p) => p.doc.junctions.map((j) => j.id)), ...forks.map((f) => f.id)]);
    for (const f of forks) {
      const issues = validateFork({ ...f, aiDisclosure: 'human-edited with AI assistance', citations: f.citations ?? [], links: f.links ?? [], choices: (f.choices ?? []).map((c, i) => ({ id: `${i}`, ...c })) });
      expect(issues.filter((i) => i.code !== 'privacy-reminder')).toEqual([]);
      expect(ids.has(f.parent)).toBe(true);
      for (const l of f.links ?? []) expect(ids.has(l.to)).toBe(true);
    }
    for (const p of passages) for (const j of p.doc.junctions) for (const l of j.links) expect(ids.has(l.to)).toBe(true);
    expect(new Set(forks.map((f) => f.stamp)).size).toBe(3);
    expect(new Set(forks.map((f) => f.type)).size).toBe(3);
  });
});
