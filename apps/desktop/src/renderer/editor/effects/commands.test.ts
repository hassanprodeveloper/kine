import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../commands/types';
import { addEffect, insertEffectLayer, removeEffect, setBackground, setEffectEnabled, updateEffectParams } from './commands';

const F = 5000;
const ctx = (t = 0): EditContext => ({ fps: 24, currentTime: t, selectedIds: [] });
const base = (): EditorProject => {
  const p = emptyEditorProject();
  p.tracks.main.elements = [{ type: 'video', id: 'c0', name: 'c0', startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId: 'a', source: null }];
  p.tracks.overlay = [{ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden: false, elements: [{ type: 'graphic', id: 'g', name: 'Rectangle', startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', definitionId: 'rectangle', params: {} }] }];
  return p;
};
const effectsOf = (p: EditorProject, id: string) => ((p.tracks.main.elements.concat(...p.tracks.overlay.map((t) => t.elements)).find((e) => e.id === id) as { effects?: unknown[] }).effects ?? []);

describe('effect commands (E7-T02c)', () => {
  it('addEffect adds blur with defaults, enabled, smallest unused id, and flips origin through targets', () => {
    const one = addEffect('c0', 'blur').apply(base(), ctx())!;
    expect(effectsOf(one.project, 'c0')).toEqual([{ id: 'blur-1', type: 'blur', params: { intensity: 15 }, enabled: true }]);
    expect(one.targets).toEqual(['c0']);
    const two = addEffect('c0', 'blur').apply(one.project, ctx())!;
    expect((effectsOf(two.project, 'c0') as { id: string }[]).map((e) => e.id)).toEqual(['blur-1', 'blur-2']);
    const gap = removeEffect('c0', 'blur-1').apply(two.project, ctx())!;
    const three = addEffect('c0', 'blur').apply(gap.project, ctx())!;
    expect((effectsOf(three.project, 'c0') as { id: string }[]).map((e) => e.id)).toEqual(['blur-2', 'blur-1']);
  });
  it('refuses a missing element, an audio element and an effect element', () => {
    expect(addEffect('nope', 'blur').apply(base(), ctx())).toBeNull();
    const p = base();
    p.tracks.audio = [{ id: 'a1', name: 'A', muted: false, hidden: false, elements: [{ type: 'audio', id: 'au', name: 'au', startTime: 0, duration: F, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'user', assetId: 'x' }] }];
    expect(addEffect('au', 'blur').apply(p, ctx())).toBeNull();
    const withLayer = insertEffectLayer('blur').apply(p, ctx())!.project;
    expect(addEffect('effect-1', 'blur').apply(withLayer, ctx())).toBeNull();
  });
  it('setEffectEnabled, updateEffectParams and removeEffect edit by id; no-ops return null', () => {
    const p = addEffect('g', 'blur').apply(base(), ctx())!.project;
    const off = setEffectEnabled('g', 'blur-1', false).apply(p, ctx())!;
    expect(effectsOf(off.project, 'g')).toMatchObject([{ enabled: false }]);
    expect(setEffectEnabled('g', 'blur-1', true).apply(p, ctx())).toBeNull();
    const up = updateEffectParams('g', 'blur-1', { intensity: 40 }).apply(p, ctx())!;
    expect(effectsOf(up.project, 'g')).toMatchObject([{ params: { intensity: 40 } }]);
    expect(updateEffectParams('g', 'blur-1', { intensity: 15 }).apply(p, ctx())).toBeNull();
    expect(updateEffectParams('g', 'blur-1', { intensity: 400 }).apply(p, ctx())!.project).toBeDefined();
    expect(effectsOf(updateEffectParams('g', 'blur-1', { intensity: 400 }).apply(p, ctx())!.project, 'g')).toMatchObject([{ params: { intensity: 100 } }]);
    expect(effectsOf(removeEffect('g', 'blur-1').apply(p, ctx())!.project, 'g')).toEqual([]);
    expect(removeEffect('g', 'zzz').apply(p, ctx())).toBeNull();
  });
  it('updateEffectParams on an effect element sets its params', () => {
    const p = insertEffectLayer('blur').apply(base(), ctx())!.project;
    const r = updateEffectParams('effect-1', null, { intensity: 60 }).apply(p, ctx())!;
    expect(r.project.tracks.overlay[0]!.elements.find((e) => e.id === 'effect-1')).toMatchObject({ params: { intensity: 60 } });
    expect(r.targets).toEqual(['effect-1']);
  });
  it('insertEffectLayer places a 5 s "Blur" effect at the snapped playhead on the free top overlay, else a new top track; selected, origin user', () => {
    const p = base();
    p.tracks.overlay[0]!.elements[0]!.startTime = 200 * F;
    const r = insertEffectLayer('blur').apply(p, ctx(2 * F + 10))!;
    expect(r.project.tracks.overlay).toHaveLength(1);
    expect(r.project.tracks.overlay[0]!.elements.find((e) => e.id === 'effect-1')).toMatchObject({ type: 'effect', name: 'Blur', effectType: 'blur', startTime: 2 * F, duration: 600000, params: { intensity: 15 }, origin: 'user' });
    expect(r.selection).toEqual(['effect-1']);
    const busy = insertEffectLayer('blur').apply(r.project, ctx(3 * F))!;
    expect(busy.project.tracks.overlay.map((t) => t.id)).toEqual(['overlay-2', 'overlay-1']);
    expect(busy.project.tracks.overlay[0]!.elements[0]!.id).toBe('effect-2');
  });
  it('setBackground sets, replaces and clears; same value is a no-op', () => {
    const p = base();
    const blur = setBackground({ type: 'blur', intensity: 10 }).apply(p, ctx())!;
    expect(blur.project.background).toEqual({ type: 'blur', intensity: 10 });
    expect(blur.targets).toEqual([]);
    expect(setBackground({ type: 'blur', intensity: 10 }).apply(blur.project, ctx())).toBeNull();
    expect(setBackground(undefined).apply(blur.project, ctx())!.project.background).toBeUndefined();
    expect(setBackground(undefined).apply(p, ctx())).toBeNull();
  });
});
