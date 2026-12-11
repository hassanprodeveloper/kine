import { emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../commands/types';
import { extractAudioCommand, recoverAudioCommand, updateAudioCommand } from './extract';

const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const S = 120_000;

function video(over: Partial<EditorElement> = {}): EditorElement {
  return { id: 'v1', name: 'S001_SH01_T01', type: 'video', startTime: 0, duration: 2 * S, trimStart: 5000, trimEnd: 0, hidden: false, origin: 'auto', assetId: 'a1', muted: false, source: null, volume: -3, retime: { rate: 2 }, ...over } as EditorElement;
}
function film(v: EditorElement = video()): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [v, { ...video({ id: 'v2', name: 'two', startTime: 2 * S }) }];
  return p;
}
const audioOf = (p: EditorProject) => p.tracks.audio.flatMap((t) => t.elements);

describe('extractAudioCommand (A-E5-4)', () => {
  it('copies timing, volume, retime and muted onto "Audio 1" and silences the video element', () => {
    const r = extractAudioCommand('v1').apply(film(video({ muted: true })), ctx)!;
    expect(r.project.tracks.audio.map((t) => t.name)).toEqual(['Audio 1']);
    expect(audioOf(r.project)).toEqual([
      { id: 'audio-1', name: 'S001_SH01_T01', type: 'audio', assetId: 'a1', startTime: 0, duration: 2 * S, trimStart: 5000, trimEnd: 0, hidden: false, origin: 'user', muted: true, volume: -3, retime: { rate: 2 } },
    ]);
    const v = r.project.tracks.main.elements[0]!;
    expect(v).toMatchObject({ sourceAudio: false, muted: true, origin: 'auto' });
    expect(r.project.tracks.main.elements[1]).toEqual(film().tracks.main.elements[1]);
    expect(r.targets).toEqual(['v1', 'audio-1']);
  });
  it('uses the first free audio track, else a new "Audio 2" at the bottom', () => {
    const busy = extractAudioCommand('v1').apply(film(), ctx)!.project;
    const second = extractAudioCommand('v2').apply(busy, ctx)!.project;
    expect(second.tracks.audio.map((t) => [t.name, t.elements.map((e) => e.id)])).toEqual([['Audio 1', ['audio-1', 'audio-2']]]);
    const clash = film(video({ duration: 4 * S }));
    const p = extractAudioCommand('v1').apply(clash, ctx)!.project;
    const q = extractAudioCommand('v2').apply(p, ctx)!.project;
    expect(q.tracks.audio.map((t) => [t.id, t.name, t.elements.map((e) => e.id)])).toEqual([['audio-1', 'Audio 1', ['audio-1']], ['audio-2', 'Audio 2', ['audio-2']]]);
  });
  it('is null for a missing id, a placeholder or an already extracted video', () => {
    expect(extractAudioCommand('nope').apply(film(), ctx)).toBeNull();
    const ph = film();
    ph.tracks.main.elements[0] = { id: 'v1', name: 'x', type: 'placeholder', startTime: 0, duration: S, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: 's', sceneId: 'sc' } as EditorElement;
    expect(extractAudioCommand('v1').apply(ph, ctx)).toBeNull();
    const done = extractAudioCommand('v1').apply(film(), ctx)!.project;
    expect(extractAudioCommand('v1').apply(done, ctx)).toBeNull();
  });
  it('recover sets sourceAudio true and keeps the audio element; undo of extract restores the input', () => {
    const start = film();
    const ext = extractAudioCommand('v1').apply(start, ctx)!.project;
    const rec = recoverAudioCommand('v1').apply(ext, ctx)!;
    expect(rec.project.tracks.main.elements[0]).toMatchObject({ sourceAudio: true });
    expect(audioOf(rec.project)).toHaveLength(1);
    expect(rec.targets).toEqual(['v1']);
    expect(recoverAudioCommand('v1').apply(start, ctx)).toBeNull();
    expect(start).toEqual(film()); // input untouched
  });
});

describe('updateAudioCommand', () => {
  it('sets volume or muted on a video or audio element, null when unchanged', () => {
    const p = film();
    const r = updateAudioCommand('v1', { volume: -6 }, 'Volume').apply(p, ctx)!;
    expect(r.project.tracks.main.elements[0]).toMatchObject({ volume: -6 });
    expect(r.targets).toEqual(['v1']);
    expect(updateAudioCommand('v1', { volume: -3 }, 'Volume').apply(p, ctx)).toBeNull();
    expect(updateAudioCommand('v1', { muted: true }, 'Mute').apply(p, ctx)!.project.tracks.main.elements[0]).toMatchObject({ muted: true });
  });
});
