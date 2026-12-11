// Tests for the retime command (E5-T04a, A-E5-6).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { EditorProjectSchema, TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../../commands/types';
import { setKeepPitchCommand, setRateCommand } from './retime';

const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const base = (id: string, startTime: number, duration: number) => ({ id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const });
const vid = (id: string, s: number, d: number, extra: Partial<EditorElement> = {}): EditorElement => ({ ...base(id, s, d), type: 'video', assetId: 'x', muted: false, source: null, ...extra }) as EditorElement;
const project = (): EditorProject => {
  const p = emptyEditorProject();
  p.tracks.main.elements = [vid('a', 0, 2 * S), vid('b', 2 * S, 2 * S)];
  p.tracks.audio = [{ id: 'au', name: 'Audio 1', muted: false, hidden: false, elements: [{ ...base('t', 0, 2 * S), type: 'audio', assetId: 'y', muted: false } as EditorElement] }];
  return p;
};

describe('setRateCommand', () => {
  it('rate 2 halves the duration and stores retime', () => {
    const cmd = setRateCommand('t', 2, project(), false);
    if ('error' in cmd) throw new Error('unexpected');
    const r = cmd.apply(project(), ctx)!;
    expect(r.project.tracks.audio[0]!.elements[0]).toMatchObject({ duration: S, retime: { rate: 2 } });
    expect(r.targets).toEqual(['t']);
    expect(() => EditorProjectSchema.parse(r.project)).not.toThrow();
  });
  it('rate 1 removes retime', () => {
    const p = project();
    Object.assign(p.tracks.audio[0]!.elements[0]!, { retime: { rate: 2 }, duration: S });
    const cmd = setRateCommand('t', 1, p, false);
    if ('error' in cmd) throw new Error('unexpected');
    const el = cmd.apply(p, ctx)!.project.tracks.audio[0]!.elements[0]!;
    expect('retime' in el).toBe(false);
    expect(el.duration).toBe(2 * S);
  });
  it('slower with a clip right after and Ripple off: no_room', () => {
    expect(setRateCommand('a', 0.5, project(), false)).toEqual({ error: 'no_room' });
  });
  it('Ripple on shifts later elements on the track', () => {
    const cmd = setRateCommand('a', 0.5, project(), true);
    if ('error' in cmd) throw new Error('unexpected');
    const r = cmd.apply(project(), ctx)!;
    expect(r.project.tracks.main.elements[0]!.duration).toBe(4 * S);
    expect(r.project.tracks.main.elements[1]!.startTime).toBe(4 * S);
  });
  it('unknown id or same rate: a command that does nothing', () => {
    const none = setRateCommand('zz', 2, project(), false);
    if ('error' in none) throw new Error('unexpected');
    expect(none.apply(project(), ctx)).toBeNull();
    const same = setRateCommand('a', 1, project(), false);
    if ('error' in same) throw new Error('unexpected');
    expect(same.apply(project(), ctx)).toBeNull();
  });
});

describe('setKeepPitchCommand (E5-T04c)', () => {
  const retimed = (): EditorProject => {
    const p = project();
    Object.assign(p.tracks.audio[0]!.elements[0]!, { retime: { rate: 2 }, duration: S });
    return p;
  };
  it('on stores maintainPitch, off removes it; duration unchanged; schema-valid', () => {
    const on = setKeepPitchCommand('t', true).apply(retimed(), ctx)!;
    expect(on.project.tracks.audio[0]!.elements[0]).toMatchObject({ duration: S, retime: { rate: 2, maintainPitch: true } });
    expect(() => EditorProjectSchema.parse(on.project)).not.toThrow();
    const off = setKeepPitchCommand('t', false).apply(on.project, ctx)!;
    expect((off.project.tracks.audio[0]!.elements[0] as { retime: object }).retime).toEqual({ rate: 2 });
  });
  it('does nothing at rate 1 (no retime), for the same value or an unknown id', () => {
    expect(setKeepPitchCommand('t', true).apply(project(), ctx)).toBeNull();
    expect(setKeepPitchCommand('t', false).apply(retimed(), ctx)).toBeNull();
    expect(setKeepPitchCommand('zz', true).apply(retimed(), ctx)).toBeNull();
  });
  it('a later rate change keeps the flag', () => {
    const p = setKeepPitchCommand('t', true).apply(retimed(), ctx)!.project;
    const cmd = setRateCommand('t', 4, p, false);
    if ('error' in cmd) throw new Error('unexpected');
    expect(cmd.apply(p, ctx)!.project.tracks.audio[0]!.elements[0]).toMatchObject({ retime: { rate: 4, maintainPitch: true } });
  });
});
