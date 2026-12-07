import { expect, it } from 'vitest';
import type { SoundPlan } from '@kine/schema';
import { buildTimeline } from './build';
import type { TimelineInput } from './types';

const plan = (p: Partial<SoundPlan>): SoundPlan => ({ ambience: 'a', foley: [], music: { state: 'none', note: '' }, entries: [], silences: [], transitions: [], isTurn: false, ...p });
const cut = (ord: number, s: number, e: number, dialogue: string | null = null) => ({ ord, startSec: s, endSec: e, dialogue });
const input = (sound: SoundPlan | null = null): TimelineInput => ({
  scenes: [
    { id: 'sc1', sound, shots: [{ id: 'a', durationSec: 4, cuts: [cut(1, 0, 4, 'Hello')] }, { id: 'b', durationSec: 6, cuts: [cut(1, 0, 2), cut(2, 2, 6)] }] },
    { id: 'sc2', sound: null, shots: [{ id: 'c', durationSec: 5, cuts: [cut(1, 0, 5)] }] },
  ],
});

it('cut starts are cumulative across scenes and end at the sum', () => {
  const tl = buildTimeline(input());
  const cuts = tl.items.filter((i) => i.kind === 'cut');
  expect(cuts.map((c) => [c.shotId, c.cutOrd, c.start, c.end])).toEqual([['a', 1, 0, 4], ['b', 1, 4, 6], ['b', 2, 6, 10], ['c', 1, 10, 15]]);
  expect(tl.durationSec).toBe(15);
});

it('a cut with dialogue gives one subtitle over the cut', () => {
  const subs = buildTimeline(input()).items.filter((i) => i.kind === 'subtitle');
  expect(subs).toEqual([{ kind: 'subtitle', sceneId: 'sc1', shotId: 'a', cutOrd: 1, start: 0, end: 4, text: 'Hello' }]);
});

it('cues sit on their cut; j_cut leads, l_cut trails; silence at cut start', () => {
  const tl = buildTimeline(input(plan({
    entries: [{ shotId: 'a', cutOrd: 1, sound: 'door' }, { shotId: 'b', cutOrd: 1, sound: 'wind' }],
    silences: [{ shotId: 'b', cutOrd: 2, durationSec: 1, reason: '' }],
    transitions: [{ kind: 'j_cut', fromShotId: 'a', toShotId: 'b', leadSec: 0.5 }, { kind: 'l_cut', fromShotId: 'a', toShotId: 'b', leadSec: 1 }],
  })));
  const cues = tl.items.filter((i) => i.kind === 'cue');
  expect(cues).toEqual([
    { kind: 'cue', sceneId: 'sc1', shotId: 'a', cutOrd: 1, start: 0, end: 5, text: 'door', lead: 0 },
    { kind: 'cue', sceneId: 'sc1', shotId: 'b', cutOrd: 1, start: 3.5, end: 6, text: 'wind', lead: 0.5 },
  ]);
  expect(tl.items.filter((i) => i.kind === 'silence')).toEqual([{ kind: 'silence', sceneId: 'sc1', shotId: 'b', cutOrd: 2, start: 6, end: 7 }]);
});

it('keeps items for a missing cut in orphans; sorts by start then kind', () => {
  const tl = buildTimeline(input(plan({ entries: [{ shotId: 'b', cutOrd: 3, sound: 'x' }], silences: [{ shotId: 'zz', cutOrd: 1, durationSec: 1, reason: '' }] })));
  expect(tl.orphans.map((o) => [o.kind, o.shotId, o.cutOrd, o.start])).toEqual([['cue', 'b', 3, null], ['silence', 'zz', 1, null]]);
  const starts = tl.items.map((i) => i.start);
  expect(starts).toEqual([...starts].sort((x, y) => x - y));
});

it('is deterministic', () => {
  expect(buildTimeline(input())).toEqual(buildTimeline(input()));
});
