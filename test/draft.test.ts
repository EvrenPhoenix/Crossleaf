import { describe, expect, it } from 'vitest';
import { append, branch, follow, isEnding, newChoice, newEnding, newStep, starter } from '../src/lib/draft';
import { summaryOf } from '../src/lib/naming';
import { type JunctionDoc, passageDocSchema } from '../src/lib/schema';
import { validatePassage } from '../src/lib/validator';

/** Where each choice goes, as places in the list: `end` for an ending of its own, `?` for nowhere. */
const map = (steps: JunctionDoc[]) => steps.map((j) => j.choices.map((c) => (c.ending ? 'end' : c.next ? steps.findIndex((x) => x.id === c.next) : '?')));
const add = (steps: JunctionDoc[], j = newStep()) => follow(steps, append(steps, j));
const story = (n: number) => {
  let steps = starter().junctions;
  while (steps.length < n) steps = add(steps);
  return steps;
};

describe('a story joining itself up', () => {
  it('starts whole, so words are all it needs', () => {
    const doc = starter('Kettle');
    expect(passageDocSchema.safeParse(doc).success).toBe(true);
    expect(map(doc.junctions)).toEqual([[1, 1], []]);
    expect(validatePassage(doc).filter((i) => i.level === 'error').map((i) => i.message)).toEqual([
      'Add a one-line summary, so people know what it is about.', 'Step 1 is empty.', 'Step 1 has no choices yet. Say what they could do.', 'The ending is empty.',
    ]);
  });
  it('puts each new step before the ending, and leads to it', () => {
    expect(map(story(4))).toEqual([[1, 1], [2, 2], [3, 3], []]);
    expect(isEnding(story(4).at(-1))).toBe(true);
  });
  it('mends itself when a step is moved or removed', () => {
    const steps = story(5);
    const moved = follow(steps, [steps[0]!, steps[2]!, steps[1]!, steps[3]!, steps[4]!]);
    expect(map(moved)).toEqual([[1, 1], [2, 2], [3, 3], [4, 4], []]);
    expect(map(follow(steps, steps.filter((_, i) => i !== 2)))).toEqual([[1, 1], [2, 2], [3, 3], []]);
  });
  it('keeps what the author decided', () => {
    const steps = story(4);
    steps[0]!.choices[1]!.next = steps[3]!.id;
    Object.assign(steps[1]!.choices[0]!, { ending: true, next: null });
    expect(map(add(steps))).toEqual([[1, 4], ['end', 2], [3, 3], [4, 4], []]);
    // Until the place it was sent to is gone. Then it goes on like the rest.
    expect(map(follow(steps, [...steps.slice(0, 3), newEnding()]))[0]).toEqual([1, 3 - 2]);
  });
  it('gives a choice a step of its own without disturbing the others', () => {
    const steps = story(3);
    const own = newStep();
    const list = branch(steps, steps[0]!.id, steps[0]!.choices[1]!.id, own);
    expect(map(list)).toEqual([[1, 2], [3, 3], [3, 3], []]);
    expect(list[2]!.id).toBe(own.id);
  });
  it('sends a new choice on with the rest, and says so when there is nowhere to go', () => {
    const steps = story(2);
    steps[0]!.choices.push(newChoice());
    expect(map(follow(steps, steps))).toEqual([[1, 1, 1], []]);
    expect(map(follow(steps, steps.slice(0, 1)))).toEqual([['?', '?', '?']]);
  });
});

describe('a summary nobody had to write', () => {
  it('uses whole sentences where it can', () => {
    expect(summaryOf('It is 3 am. **A pipe** has burst.[^1]\n\nThe owner is asleep.', 32)).toBe('It is 3 am. A pipe has burst.');
    expect(summaryOf('One very long sentence that goes on and on without a stop', 20).length).toBeLessThanOrEqual(21);
    expect(summaryOf('')).toBe('');
  });
});
