import { describe, expect, it } from 'vitest';
import { emptyEditorProject, TICKS_PER_SECOND as S, type EditorElement, type EditorProject } from '@kine/schema';
import { mapTranscripts, type AssetTranscript } from './map';

const base = { name: '', startTime: 0, duration: 10 * S, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const };
const vid = (o: object = {}): EditorElement => ({ ...base, id: 'v', type: 'video', assetId: 'a', muted: false, source: null, ...o }) as EditorElement;
function proj(main: EditorElement[]): EditorProject {
  const p = emptyEditorProject();
  return { ...p, tracks: { ...p.tracks, main: { ...p.tracks.main, elements: main } } };
}
const tr = (...segs: [number, number][]): AssetTranscript[] => [{ assetId: 'a', segments: segs.map(([s, e], i) => ({ text: `t${i}`, startMs: s, endMs: e })) }];

describe('mapTranscripts', () => {
  it('applies trim and start offset', () => {
    const out = mapTranscripts(proj([vid({ startTime: 5 * S, trimStart: 2 * S })]), tr([3000, 4000]));
    expect(out).toEqual([{ text: 't0', start: 6, end: 7 }]);
  });
  it('divides by the retime rate', () => {
    const out = mapTranscripts(proj([vid({ retime: { rate: 2 } })]), tr([2000, 4000]));
    expect(out).toEqual([{ text: 't0', start: 1, end: 2 }]);
  });
  it('clips at both edges', () => {
    const out = mapTranscripts(proj([vid({ startTime: 1 * S, duration: 4 * S, trimStart: 2 * S })]), tr([1000, 4000], [5000, 9000]));
    expect(out).toEqual([
      { text: 't0', start: 1, end: 3 },
      { text: 't1', start: 4, end: 5 },
    ]);
  });
  it('drops a segment outside the span', () => {
    expect(mapTranscripts(proj([vid({ duration: 2 * S })]), tr([5000, 6000]))).toEqual([]);
    expect(mapTranscripts(proj([vid({ trimStart: 3 * S })]), tr([0, 1000]))).toEqual([]);
  });
  it('ignores a muted or hidden element', () => {
    expect(mapTranscripts(proj([vid({ muted: true })]), tr([0, 1000]))).toEqual([]);
    expect(mapTranscripts(proj([vid({ hidden: true })]), tr([0, 1000]))).toEqual([]);
  });
  it('yields segments once per element, sorted by start', () => {
    const out = mapTranscripts(proj([vid({ id: 'v1' }), vid({ id: 'v2', startTime: 20 * S, duration: 2 * S })]), tr([0, 1000], [1000, 2000]));
    expect(out.map((o) => [o.text, o.start])).toEqual([['t0', 0], ['t1', 1], ['t0', 20], ['t1', 21]]);
  });
});
