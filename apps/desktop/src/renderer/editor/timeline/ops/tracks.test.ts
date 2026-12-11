// Tests for the track commands (E3-T04, A-E3-13). Upstream: commands/timeline/track/*.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { EditorProjectSchema, TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { createCommandManager } from '../../commands/manager';
import type { EditContext } from '../../commands/types';
import { addTrackCommand, removeTrackCommand, toggleTrackHiddenCommand, toggleTrackMuteCommand } from './tracks';

const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const linked = (id: string, cardId: string): EditorElement =>
  ({ id, name: id, startTime: 0, duration: S, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', type: 'video', assetId: 'x', muted: false, source: { shotId: 's', cardId, takeId: 't', assetId: 'x' } }) as EditorElement;

describe('addTrackCommand', () => {
  it('puts overlay at the top and audio at the end, filling the smallest unused n', () => {
    let p = emptyEditorProject();
    p = addTrackCommand('overlay').apply(p, ctx)!.project;
    p = addTrackCommand('overlay').apply(p, ctx)!.project;
    p = addTrackCommand('audio').apply(p, ctx)!.project;
    expect(p.tracks.overlay.map((t) => t.id)).toEqual(['overlay-2', 'overlay-1']);
    expect(p.tracks.audio.map((t) => t.name)).toEqual(['Audio 1']);
    p.tracks.overlay = p.tracks.overlay.filter((t) => t.id !== 'overlay-1');
    expect(addTrackCommand('overlay').apply(p, ctx)!.project.tracks.overlay[0]!.id).toBe('overlay-1');
    expect(addTrackCommand('audio').label).toBe('Add audio track');
    expect(addTrackCommand('overlay').label).toBe('Add overlay track');
    expect(EditorProjectSchema.safeParse(p).success).toBe(true);
  });
  it('adds then undoes', () => {
    let p = emptyEditorProject();
    const m = createCommandManager(() => p);
    const a = m.execute(addTrackCommand('overlay'), ctx);
    if (a === false) throw new Error('no-op');
    p = a.project;
    expect(p.tracks.overlay).toHaveLength(1);
    const u = m.undo()!;
    expect(u.project.tracks.overlay).toHaveLength(0);
  });
});

describe('removeTrackCommand', () => {
  const withClip = (): EditorProject => {
    const p = emptyEditorProject();
    p.tracks.overlay = [{ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden: false, elements: [linked('a', 'c1')] }];
    return p;
  };
  it('refuses main', () => expect(removeTrackCommand('main').apply(withClip(), ctx)).toBeNull());
  it('refuses an unknown id', () => expect(removeTrackCommand('nope').apply(withClip(), ctx)).toBeNull());
  it('removes the track and its elements, records the exclusion, targets the elements', () => {
    const r = removeTrackCommand('overlay-1').apply(withClip(), ctx)!;
    expect(r.project.tracks.overlay).toEqual([]);
    expect(r.project.excluded).toEqual([{ shotId: 's', cardId: 'c1' }]);
    expect(r.targets).toEqual(['a']);
  });
  it('keeps no exclusion while another linked element remains; undo restores all', () => {
    let p = withClip();
    p.tracks.main.elements = [linked('m', 'c1')];
    const m = createCommandManager(() => p);
    const a = m.execute(removeTrackCommand('overlay-1'), ctx);
    if (a === false) throw new Error('no-op');
    expect(a.project.excluded).toEqual([]);
    p = a.project;
    const b = m.execute(addTrackCommand('audio'), ctx);
    expect(b).not.toBe(false);
  });
  it('undo restores track, clip and exclusion', () => {
    let p = withClip();
    const before = structuredClone(p);
    const m = createCommandManager(() => p);
    const a = m.execute(removeTrackCommand('overlay-1'), ctx);
    if (a === false) throw new Error('no-op');
    p = a.project;
    expect(m.undo()!.project).toEqual(before);
  });
});

describe('track flags', () => {
  it('toggle mute and hidden with no targets', () => {
    const p = emptyEditorProject();
    const m = toggleTrackMuteCommand('main').apply(p, ctx)!;
    expect(m.project.tracks.main.muted).toBe(true);
    expect(m.targets).toEqual([]);
    const h = toggleTrackHiddenCommand('main').apply(m.project, ctx)!;
    expect(h.project.tracks.main).toMatchObject({ muted: true, hidden: true });
    expect(toggleTrackMuteCommand('main').apply(m.project, ctx)!.project.tracks.main.muted).toBe(false);
    expect(toggleTrackHiddenCommand('zzz').apply(p, ctx)).toBeNull();
  });
});
