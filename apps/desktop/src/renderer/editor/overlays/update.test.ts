import { defaultTextStyle, emptyEditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../commands/types';
import { insertOverlayCommand, textElement } from './insert';
import { updateElementCommand } from './update';

const RED = ['#', 'ff0000'].join('');
const GREEN = ['#', '00ff00'].join('');
const BIG = 48;
const BLACK = ['#', '000000'].join('');
const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const base = () => insertOverlayCommand(textElement()).apply(emptyEditorProject(), ctx)!.project;
const text = (p: ReturnType<typeof base>) => {
  const e = p.tracks.overlay[0]!.elements[0]!;
  if (e.type !== 'text') throw new Error('not text');
  return e;
};

describe('updateElementCommand', () => {
  it('merges style fields and targets the element', () => {
    const r = updateElementCommand('text-1', { style: { fontSize: BIG, fontWeight: 'bold' } }, 'Size').apply(base(), ctx)!;
    expect(text(r.project).style).toMatchObject({ fontSize: BIG, fontWeight: 'bold', fontFamily: 'Arial' });
    expect(r.targets).toEqual(['text-1']);
  });
  it('merges a partial background', () => {
    const r = updateElementCommand('text-1', { style: { background: { enabled: true } } }, 'Background').apply(base(), ctx)!;
    expect(text(r.project).style!.background).toMatchObject({ enabled: true, color: BLACK });
  });
  it('content also sets the name to the first line, max 40 chars', () => {
    const r = updateElementCommand('text-1', { content: `${'x'.repeat(50)}\nsecond` }, 'Text').apply(base(), ctx)!;
    expect(text(r.project).name).toBe('x'.repeat(40));
    expect(text(r.project).content).toContain('second');
  });
  it('null when nothing changes or the id is unknown', () => {
    expect(updateElementCommand('text-1', { style: { fontSize: defaultTextStyle().fontSize } }, 'Size').apply(base(), ctx)).toBeNull();
    expect(updateElementCommand('nope', { content: 'x' }, 'Text').apply(base(), ctx)).toBeNull();
  });
  it('updates transform and opacity', () => {
    const r = updateElementCommand('text-1', { transform: { x: 10 }, opacity: 0.5 }, 'Move').apply(base(), ctx)!;
    expect(text(r.project)).toMatchObject({ transform: { x: 10, y: 0, scaleX: 1 }, opacity: 0.5 });
  });
});

describe('updateElementCommand with keyframes (E7-T04a, A-E7-9)', () => {
  const S = 120_000;
  const withFade = () => {
    const p = base();
    const e = p.tracks.overlay[0]!.elements[0]!;
    Object.assign(e, { animations: { opacity: { keys: [{ id: 'a', time: 0, value: 0, segmentToNext: 'linear', tangentMode: 'auto' }, { id: 'b', time: S, value: 1, segmentToNext: 'linear', tangentMode: 'auto' }] } } });
    return p;
  };
  it('an animated property writes a key at the playhead and leaves the base value', () => {
    const r = updateElementCommand('text-1', { opacity: 0.25 }, 'Opacity').apply(withFade(), { ...ctx, currentTime: 30_000 })!;
    const e = text(r.project) as unknown as { opacity?: number; animations: { opacity: { keys: { time: number; value: number }[] } } };
    expect(e.opacity).toBe(1);
    expect(e.animations.opacity.keys.map((k) => [k.time, k.value])).toEqual([[0, 0], [30_000, 0.25], [S, 1]]);
  });
  it('the playhead is relative to the element start and snapped to the frame', () => {
    const p = withFade();
    p.tracks.overlay[0]!.elements[0]!.startTime = S;
    const r = updateElementCommand('text-1', { opacity: 0.25 }, 'Opacity').apply(p, { ...ctx, currentTime: S + 5007 })!;
    const e = text(r.project) as unknown as { animations: { opacity: { keys: { time: number }[] } } };
    expect(e.animations.opacity.keys.map((k) => k.time)).toEqual([0, 5000, S]);
  });
  it('properties without a channel still set the base value', () => {
    const r = updateElementCommand('text-1', { opacity: 0.25, transform: { x: 9 } }, 'Move').apply(withFade(), { ...ctx, currentTime: 30_000 })!;
    expect(text(r.project)).toMatchObject({ transform: { x: 9 } });
  });
  it('style colour and graphic-style params route through channels', () => {
    const p = withFade();
    Object.assign(p.tracks.overlay[0]!.elements[0]!, { animations: { 'style.color': { keys: [{ id: 'c', time: 0, value: RED }] } } });
    const r = updateElementCommand('text-1', { style: { color: GREEN } }, 'Colour').apply(p, { ...ctx, currentTime: 5000 })!;
    const e = text(r.project) as unknown as { style: { color: string }; animations: Record<string, { keys: { time: number; value: string }[] }> };
    expect(e.style.color).toBe(defaultTextStyle().color);
    expect(e.animations['style.color']!.keys.map((k) => [k.time, k.value])).toEqual([[0, RED], [5000, GREEN]]);
  });
  it('effect params route through channels', () => {
    const p = base();
    Object.assign(p.tracks.overlay[0]!.elements[0]!, { effects: [{ id: 'fx1', type: 'blur', params: { intensity: 10 }, enabled: true }], animations: { 'effects.fx1.params.intensity': { keys: [{ id: 'k', time: 0, value: 0, segmentToNext: 'linear', tangentMode: 'auto' }] } } });
    const r = updateElementCommand('text-1', { effectParams: { fx1: { intensity: 60 } } }, 'Blur').apply(p, { ...ctx, currentTime: 5000 })!;
    const e = text(r.project) as unknown as { effects: { params: { intensity: number } }[]; animations: Record<string, { keys: { time: number; value: number }[] }> };
    expect(e.effects[0]!.params.intensity).toBe(10);
    expect(e.animations['effects.fx1.params.intensity']!.keys.map((k) => [k.time, k.value])).toEqual([[0, 0], [5000, 60]]);
  });
});
