import { expect, it } from 'vitest';
import type { SoundPlan } from '@kine/schema';
import { buildTimeline } from './build';
import { timelineCheck } from './check';
import type { Timeline } from './types';

const plan = (p: Partial<SoundPlan>): SoundPlan => ({ ambience: 'a', foley: [], music: { state: 'none', note: '' }, entries: [], silences: [], transitions: [], isTurn: false, ...p });
const build = (sound: SoundPlan) => buildTimeline({ scenes: [{ id: 's', sound, shots: [
  { id: 'a', durationSec: 4, cuts: [{ ord: 1, startSec: 0, endSec: 4, dialogue: null }] },
  { id: 'b', durationSec: 6, cuts: [{ ord: 1, startSec: 0, endSec: 2, dialogue: null }, { ord: 2, startSec: 2, endSec: 6, dialogue: null }] },
] }] });

it('a J-cut of 0.5 s is not flagged', () => {
  const tl = build(plan({ entries: [{ shotId: 'b', cutOrd: 1, sound: 'x' }], transitions: [{ kind: 'j_cut', fromShotId: 'a', toShotId: 'b', leadSec: 0.5 }] }));
  expect(timelineCheck(tl)).toEqual([]);
});

it('a cue moved 1 s early without a J-cut is cue_off_cut', () => {
  const tl = build(plan({ entries: [{ shotId: 'b', cutOrd: 1, sound: 'x' }] }));
  const cue = tl.items.find((i) => i.kind === 'cue');
  if (cue === undefined) throw new Error('no cue');
  cue.start -= 1;
  const f = timelineCheck(tl);
  expect(f.map((x) => [x.code, x.shotId, x.cutOrd, x.atSec])).toEqual([['cue_off_cut', 'b', 1, 3]]);
});

it('within tolerance passes', () => {
  const tl = build(plan({ entries: [{ shotId: 'a', cutOrd: 1, sound: 'x' }] }));
  const cue = tl.items.find((i) => i.kind === 'cue');
  if (cue === undefined) throw new Error('no cue');
  cue.start -= 0.04;
  expect(timelineCheck(tl)).toEqual([]);
});

it('an entry for cut 3 of a two-cut shot is cue_orphan', () => {
  const tl = build(plan({ entries: [{ shotId: 'b', cutOrd: 3, sound: 'x' }] }));
  const f = timelineCheck(tl);
  expect(f.map((x) => [x.code, x.shotId, x.cutOrd, x.atSec])).toEqual([['cue_orphan', 'b', 3, null]]);
});

it('empty timeline has no findings', () => {
  const tl: Timeline = { items: [], orphans: [], durationSec: 0 };
  expect(timelineCheck(tl)).toEqual([]);
});
