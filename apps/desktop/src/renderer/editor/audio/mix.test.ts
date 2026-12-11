import { describe, expect, it } from 'vitest';
import { emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { audibleElements, audioSpans, dbToGain } from './mix';

const base = { name: '', startTime: 0, duration: 1000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const };
const vid = (o: object = {}): EditorElement => ({ ...base, id: 'v', type: 'video', assetId: 'a', muted: false, source: null, ...o }) as EditorElement;
const aud = (o: object = {}): EditorElement => ({ ...base, id: 'au', type: 'audio', assetId: 'b', muted: false, ...o }) as EditorElement;

function proj(main: EditorElement[], audio: EditorElement[] = [], track: { muted?: boolean; hidden?: boolean } = {}): EditorProject {
  const p = emptyEditorProject();
  return {
    ...p,
    tracks: {
      ...p.tracks,
      main: { ...p.tracks.main, ...track, elements: main },
      audio: audio.length ? [{ id: 't', name: 't', muted: false, hidden: false, elements: audio }] : [],
    },
  };
}

describe('dbToGain', () => {
  it('converts and clamps', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbToGain(-100)).toBeCloseTo(0.001, 6);
    expect(dbToGain(50)).toBeCloseTo(10, 6);
  });
});

describe('audibleElements', () => {
  it('lists unmuted visible elements, including audio tracks', () => {
    expect(audibleElements(proj([vid()], [aud()])).map((a) => a.element.id)).toEqual(['v', 'au']);
  });
  it.each([
    ['muted element', proj([vid({ muted: true })])],
    ['muted track', proj([vid()], [], { muted: true })],
    ['hidden element', proj([vid({ hidden: true })])],
    ['hidden track', proj([vid()], [], { hidden: true })],
    ['sourceAudio false', proj([vid({ sourceAudio: false })])],
  ])('%s is silent', (_n, p) => {
    expect(audibleElements(p)).toEqual([]);
  });
  it('applies volume as gain', () => {
    expect(audibleElements(proj([vid({ volume: -6 })]))[0]!.gain).toBeCloseTo(0.501, 3);
  });
  it('an audio element on an audio track is audible', () => {
    expect(audibleElements(proj([], [aud()]))).toHaveLength(1);
  });
});

describe('audioSpans', () => {
  it('lists two overlapping elements', () => {
    const s = audioSpans(proj([vid()], [aud({ startTime: 500 })]), 0, 2000);
    expect(s.map((x) => x.assetId)).toEqual(['a', 'b']);
  });
  it('clips to the window and computes sourceFrom', () => {
    const s = audioSpans(proj([vid({ startTime: 100, trimStart: 40 })]), 300, 2000);
    expect(s).toEqual([{ assetId: 'a', gain: 1, timelineFrom: 300, timelineTo: 1100, sourceFrom: 240, rate: 1, keepPitch: false }]);
  });
  it('rate 2: the source span doubles and sourceFrom follows the rate', () => {
    const s = audioSpans(proj([vid({ startTime: 100, trimStart: 40, duration: 500, retime: { rate: 2 } })]), 300, 2000);
    expect(s).toEqual([{ assetId: 'a', gain: 1, timelineFrom: 300, timelineTo: 600, sourceFrom: 440, rate: 2, keepPitch: false }]);
  });
  it('Keep pitch is set only for a retimed clip with maintainPitch (E5-T04c)', () => {
    const on = audioSpans(proj([vid({ startTime: 0, duration: 500, retime: { rate: 2, maintainPitch: true } })]), 0, 2000);
    expect(on[0]!.keepPitch).toBe(true);
    const off = audioSpans(proj([vid({ startTime: 0, duration: 500, retime: { rate: 2 } })]), 0, 2000);
    expect(off[0]!.keepPitch).toBe(false);
  });
  it('skips elements outside the window', () => {
    expect(audioSpans(proj([vid()]), 1000, 2000)).toEqual([]);
  });
});
