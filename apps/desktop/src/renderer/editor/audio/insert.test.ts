import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { createCommandManager } from '../commands/manager';
import type { EditContext } from '../commands/types';
import { insertAudioCommand } from './insert';

const F = 5000;
const ctx = (t: number): EditContext => ({ fps: 24, currentTime: t, selectedIds: [] });
const credit = { source: 'freesound', soundId: 7, name: 'Tone', author: 'Ann', license: 'cc0', licenseName: 'CC0', url: 'https://freesound.org/s/7/' } as const;
const clip = { assetId: 'a1', name: 'Tone', durationMs: 2000 };

describe('insertAudioCommand', () => {
  it('creates "Audio 1" on an empty project, at the snapped playhead, with the snapped duration', () => {
    const r = insertAudioCommand(clip).apply(emptyEditorProject(), ctx(F + 10))!;
    expect(r.project.tracks.audio.map((t) => t.name)).toEqual(['Audio 1']);
    expect(r.project.tracks.audio[0]!.elements[0]).toMatchObject({ id: 'audio-1', type: 'audio', assetId: 'a1', name: 'Tone', startTime: F, duration: 240000, origin: 'user' });
    expect(r.selection).toEqual(['audio-1']);
    expect(r.targets).toEqual(['audio-1']);
  });
  it('at least one frame for a tiny duration', () => {
    const r = insertAudioCommand({ ...clip, durationMs: 1 }).apply(emptyEditorProject(), ctx(0))!;
    expect(r.project.tracks.audio[0]!.elements[0]!.duration).toBe(F);
  });
  it('a busy "Audio 1" gives a new bottom "Audio 2"; a free one is reused', () => {
    const first = insertAudioCommand(clip).apply(emptyEditorProject(), ctx(0))!.project;
    const busy = insertAudioCommand(clip).apply(first, ctx(F))!;
    expect(busy.project.tracks.audio.map((t) => t.name)).toEqual(['Audio 1', 'Audio 2']);
    expect(busy.project.tracks.audio[1]!.elements[0]!.id).toBe('audio-2');
    const free = insertAudioCommand(clip).apply(first, ctx(240000))!;
    expect(free.project.tracks.audio).toHaveLength(1);
    expect(free.project.tracks.audio[0]!.elements.map((e) => e.id)).toEqual(['audio-1', 'audio-2']);
  });
  it('ids fill the smallest n', () => {
    const p = insertAudioCommand(clip).apply(emptyEditorProject(), ctx(0))!.project;
    p.tracks.audio[0]!.elements[0]!.id = 'audio-3';
    const r = insertAudioCommand(clip).apply(p, ctx(240000))!;
    expect(r.project.tracks.audio[0]!.elements.map((e) => e.id)).toEqual(['audio-3', 'audio-1']);
  });
  it('carries a credit when given', () => {
    const r = insertAudioCommand({ ...clip, credit }).apply(emptyEditorProject(), ctx(0))!;
    expect(r.project.tracks.audio[0]!.elements[0]).toMatchObject({ credit });
  });
  it('undo removes the element and the created track', () => {
    let project: EditorProject = emptyEditorProject();
    const m = createCommandManager(() => project);
    const a = m.execute(insertAudioCommand(clip), ctx(0));
    if (a !== false) project = a.project;
    expect(project.tracks.audio).toHaveLength(1);
    const u = m.undo();
    if (u !== null) project = u.project;
    expect(project.tracks.audio).toHaveLength(0);
  });
});
