import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../commands/types';
import { removeMask, setMask, updateMaskParams } from './commands';

const F = 5000;
const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const base = (): EditorProject => {
  const p = emptyEditorProject();
  p.tracks.main.elements = [{ type: 'video', id: 'c0', name: 'c0', startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId: 'a', source: null }];
  p.tracks.overlay = [{ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden: false, elements: [
    { type: 'graphic', id: 'g', name: 'Rectangle', startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', definitionId: 'rectangle', params: {} },
    { type: 'text', id: 't', name: 'T', startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', content: 'T' } as never,
  ] }];
  return p;
};
const masksOf = (p: EditorProject, id: string) => ([p.tracks.main, ...p.tracks.overlay].flatMap((t) => t.elements).find((e) => e.id === id) as { masks?: { id: string; type: string; params: Record<string, unknown> }[] }).masks;

describe('mask commands (E7-T03b)', () => {
  it('setMask adds mask-1 with the type defaults; a second call replaces it; same type is a no-op', () => {
    const r = setMask('g', 'ellipse').apply(base(), ctx)!;
    expect(masksOf(r.project, 'g')).toMatchObject([{ id: 'mask-1', type: 'ellipse', params: { feather: 0, inverted: false, strokeWidth: 0, strokeAlign: 'center', scale: 1 } }]);
    expect(r.targets).toEqual(['g']);
    expect(setMask('g', 'ellipse').apply(r.project, ctx)).toBeNull();
    const s = setMask('g', 'star').apply(r.project, ctx)!;
    expect(masksOf(s.project, 'g')).toMatchObject([{ id: 'mask-1', type: 'star' }]);
    expect(masksOf(s.project, 'g')).toHaveLength(1);
  });
  it('updateMaskParams patches params; unchanged and missing return null; feather and stroke width stay at least 0', () => {
    const p = setMask('g', 'rectangle').apply(base(), ctx)!.project;
    const w = updateMaskParams('g', { width: 100 }).apply(p, ctx)!;
    expect(masksOf(w.project, 'g')![0]!.params['width']).toBe(100);
    expect(updateMaskParams('g', { width: 100 }).apply(w.project, ctx)).toBeNull();
    expect(masksOf(updateMaskParams('g', { feather: -4 }).apply(p, ctx)?.project ?? p, 'g')![0]!.params['feather']).toBe(0);
    expect(updateMaskParams('c0', { width: 1 }).apply(base(), ctx)).toBeNull();
  });
  it('removeMask drops the mask; none is a no-op', () => {
    const p = setMask('g', 'heart').apply(base(), ctx)!.project;
    expect(masksOf(removeMask('g').apply(p, ctx)!.project, 'g')).toBeUndefined();
    expect(removeMask('g').apply(base(), ctx)).toBeNull();
  });
  it('refuses text, audio-less misses and unknown ids (types video, image, graphic only)', () => {
    expect(setMask('t', 'ellipse').apply(base(), ctx)).toBeNull();
    expect(setMask('nope', 'ellipse').apply(base(), ctx)).toBeNull();
    expect(setMask('c0', 'split').apply(base(), ctx)).not.toBeNull();
  });
});
