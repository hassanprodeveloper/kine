// Tests for ripple (E3-T03a, A-E3-9). Upstream: ripple/*.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { EditorProjectSchema, TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { applyRippleAdjustments } from './apply';
import { computeRippleAdjustments } from './diff';

const img = (id: string, startTime: number, duration: number): EditorElement => ({ id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', type: 'image', assetId: 'x' }) as EditorElement;
function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [img('a', 0, 2 * S), img('b', 2 * S, 2 * S), img('c', 4 * S, 2 * S)];
  p.tracks.overlay = [{ id: 'o1', name: 'O', muted: false, hidden: false, elements: [img('o', 5 * S, S)] }];
  return p;
}
const starts = (p: EditorProject) => p.tracks.main.elements.map((e) => [e.id, e.startTime]);

describe('ripple', () => {
  it('deleting the middle of three shifts the third left by the gap', () => {
    const before = project();
    const after = structuredClone(before);
    after.tracks.main.elements = after.tracks.main.elements.filter((e) => e.id !== 'b');
    const adj = computeRippleAdjustments(before.tracks, after.tracks);
    const out = applyRippleAdjustments(after.tracks, adj);
    expect(out.main.elements.map((e) => [e.id, e.startTime])).toEqual([['a', 0], ['c', 2 * S]]);
    expect(() => EditorProjectSchema.parse({ ...after, tracks: out })).not.toThrow();
  });
  it('shortening a trim end by one second shifts later elements on that track only', () => {
    const before = project();
    const after = structuredClone(before);
    after.tracks.main.elements[0] = { ...after.tracks.main.elements[0]!, duration: S };
    const out = applyRippleAdjustments(after.tracks, computeRippleAdjustments(before.tracks, after.tracks));
    expect(out.main.elements.map((e) => [e.id, e.startTime])).toEqual([['a', 0], ['b', S], ['c', 3 * S]]);
    expect(out.overlay[0]!.elements[0]!.startTime).toBe(5 * S);
    expect(starts(after)[1]).toEqual(['b', 2 * S]);
  });
  it('a trimmed start closes the gap, and an unchanged project yields nothing', () => {
    const before = project();
    expect(computeRippleAdjustments(before.tracks, before.tracks)).toEqual([]);
    const after = structuredClone(before);
    after.tracks.main.elements[1] = { ...after.tracks.main.elements[1]!, startTime: 3 * S, duration: S };
    const out = applyRippleAdjustments(after.tracks, computeRippleAdjustments(before.tracks, after.tracks));
    expect(out.main.elements.map((e) => [e.id, e.startTime])).toEqual([['a', 0], ['b', 2 * S], ['c', 3 * S]]);
  });
  it('does not mutate its input', () => {
    const before = project();
    const frozen = structuredClone(before.tracks);
    const after = structuredClone(before);
    after.tracks.main.elements.pop();
    applyRippleAdjustments(before.tracks, [{ trackId: 'main', elementId: 'c', newStartTime: 0 }]);
    expect(before.tracks).toEqual(frozen);
  });
});
