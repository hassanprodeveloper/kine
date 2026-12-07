import { describe, expect, it } from 'vitest';
import type { Treatment } from '@kine/schema';
import { differ, structureFingerprint } from './differ';

const s = (name: string) => ({ name, outline: 'o', reason: 'r' });
export const make = (over: Partial<Treatment> = {}): Treatment => ({
  structures: [s('A'), s('B'), s('C')], chosenIndex: 0, chosenReason: 'r', logline: 'A lighthouse keeper discovers a hidden letter', subject: 's', goal: 'g',
  openingQuestion: 'q', arc: { setup: 's', turn: 't', ending: 'e' }, endingAnswer: 'a', benchmark: null, shotList: [],
  beats: [
    { kind: 'hook', atSec: 0, text: 'h' }, { kind: 'setup', atSec: 10, text: 's' }, { kind: 'turn', atSec: 40, text: 't' },
    { kind: 'climax', atSec: 70, text: 'c' }, { kind: 'ending', atSec: 100, text: 'e' },
  ],
  ...over,
});

describe('differ', () => {
  it('fingerprints kinds with tenths of the length, falling back to the last beat then 1', () => {
    expect(structureFingerprint(make(), 200).tokens).toEqual(['hook@0', 'setup@0', 'turn@2', 'climax@3', 'ending@5']);
    expect(structureFingerprint(make(), null).tokens).toEqual(['hook@0', 'setup@1', 'turn@4', 'climax@7', 'ending@10']);
    expect(structureFingerprint(make({ beats: [{ kind: 'hook', atSec: 0, text: 'x' }] }), null).tokens).toEqual(['hook@0']);
  });
  it('scores identical treatments 1.0', () => {
    const f = structureFingerprint(make(), null);
    expect(differ(f, f)).toEqual({ structureScore: 1, loglineScore: 1 });
  });
  it('scores a reordered beat sheet lower and is deterministic', () => {
    const b = make({ beats: [...make().beats].reverse().map((x, i) => ({ ...x, atSec: i * 25 })) });
    const r = differ(structureFingerprint(make(), null), structureFingerprint(b, null));
    expect(r.structureScore).toBeLessThan(0.8);
    expect(differ(structureFingerprint(make(), null), structureFingerprint(b, null))).toEqual(r);
  });
  it('does not flag unrelated loglines', () => {
    const b = make({ logline: 'Two chefs race across Lisbon at dawn' });
    expect(differ(structureFingerprint(make(), null), structureFingerprint(b, null)).loglineScore).toBeLessThan(0.6);
  });
});
