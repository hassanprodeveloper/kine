import { beforeAll, describe, expect, it, vi } from 'vitest';
import { emptyEditorProject, ticksPerFrame, TICKS_PER_SECOND as S, type EditorElement, type EditorProject } from '@kine/schema';
import { createCommandManager } from '../commands/manager';
import type { Command, EditContext } from '../commands/types';
import { buildCaptionElement, referenceStage } from './build';
import { insertCaptionsCommand } from './insert';
import { captionTracks, styleCaptionsCommand } from './style';

beforeAll(() => {
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return { save() {}, restore() {}, font: '', textBaseline: '', measureText: (s: string) => ({ width: s.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }) };
      }
    },
  );
});

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const [WHITE, RED, GREEN] = [hex(0xffffff), hex(0xff0000), hex(0x00ff00)];
const SIZE = 5;
const fps = 24 as const;
const frame = ticksPerFrame(fps);
const stage = referenceStage(16 / 9);
const ctx: EditContext = { fps, currentTime: 0, selectedIds: [] };
const cue = (text: string, startTime: number, duration: number) => ({ text, startTime, duration });
const tracks = (p: EditorProject) => p.tracks.overlay;
/** A manager over a mutable current project, the way the store drives it. */
function session(initial: EditorProject = emptyEditorProject()) {
  let cur = initial;
  const m = createCommandManager(() => cur);
  return {
    m,
    get project() {
      return cur;
    },
    run(cmd: Command) {
      const r = m.execute(cmd, ctx);
      if (r === false) throw new Error('no change');
      cur = r.project;
    },
    undo() {
      cur = m.undo()!.project;
    },
  };
}

describe('builder', () => {
  it('wraps a long line in two and sits 54 px above the bottom', () => {
    const long = Array.from({ length: 30 }, () => 'abcdefg').join(' '); // 239 chars, 10 px each, limit 1536 px
    const el = buildCaptionElement({ n: 1, cue: cue(long, 0, 1), stage, fps });
    expect(el.content.split('\n')).toHaveLength(2);
    expect(el).toMatchObject({ id: 'caption-1', name: 'Caption 1', origin: 'user', style: { fontFamily: 'Arial', fontSize: SIZE, color: WHITE, fontWeight: 'bold', textAlign: 'center' } });
    expect(el.style!.background.enabled).toBe(false);
    const lineHeight = 5 * (1080 / 90) * el.style!.lineHeight;
    const bottom = 540 + el.transform!.y + lineHeight; // two lines: half height = one line height
    expect(bottom).toBeCloseTo(1080 - 54, 6);
  });
  it('places middle and top, and snaps times to frames', () => {
    const mid = buildCaptionElement({ n: 1, cue: { ...cue('x', 0.03, 0.001), style: { placement: { verticalAlign: 'middle' } } }, stage, fps });
    expect(mid.transform!.y).toBeCloseTo(0, 6);
    expect(mid.startTime % frame).toBe(0);
    expect(mid.duration).toBe(frame);
    const top = buildCaptionElement({ n: 2, cue: { ...cue('x', 0, 1), style: { placement: { verticalAlign: 'top' } } }, stage, fps });
    expect(540 + top.transform!.y - (5 * 12 * 1.2) / 2).toBeCloseTo(54, 6);
  });
});

describe('insertCaptionsCommand', () => {
  it('makes no command for an empty list', () => {
    expect(insertCaptionsCommand([])).toBeNull();
  });
  it('creates Captions, then Captions 2, at the top', () => {
    const t = session();
    t.run(insertCaptionsCommand([cue('one', 0, 1)])!);
    t.run(insertCaptionsCommand([cue('two', 0, 1)])!);
    expect(tracks(t.project).map((x) => x.name)).toEqual(['Captions 2', 'Captions']);
    expect(tracks(t.project)[0]!.elements[0]!.id).toBe('caption-2');
    expect(tracks(t.project)[1]!.elements[0]!.id).toBe('caption-1');
  });
  it('pushes an overlapping cue to the previous end and skips a cue left under a frame', () => {
    const cmd = insertCaptionsCommand([cue('b', 0.5, 1), cue('a', 0, 1), cue('c', 0.5, 0.4)])!;
    const r = cmd.apply(emptyEditorProject(), ctx)!;
    const els = r.project.tracks.overlay[0]!.elements;
    expect(els.map((e) => (e.type === 'text' ? e.content : ''))).toEqual(['a', 'b']);
    expect(els[1]!.startTime).toBe(els[0]!.startTime + els[0]!.duration);
    expect(cmd.result).toMatchObject({ inserted: 2, skipped: 1, trackId: 'overlay-1' });
    expect(r.selection).toBeUndefined();
  });
  it('undo removes the track and every caption in one step', () => {
    const p0 = emptyEditorProject();
    const t = session();
    t.run(insertCaptionsCommand([cue('a', 0, 1), cue('b', 1, 1)])!);
    expect(t.project.tracks.overlay).toHaveLength(1);
    expect(t.project.tracks.overlay[0]!.elements).toHaveLength(2);
    t.undo();
    expect(t.project.tracks.overlay).toEqual(p0.tracks.overlay);
    expect(t.m.canUndo).toBe(false);
  });
});

describe('styleCaptionsCommand', () => {
  const other = { type: 'text', id: 'text-1', name: 'x', startTime: 0, duration: S, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', content: 'x' } as EditorElement;
  const seeded = (): EditorProject => {
    const base = emptyEditorProject();
    return { ...base, tracks: { ...base.tracks, overlay: [{ id: 'overlay-9', name: 'Other', muted: false, hidden: false, elements: [other] }] } };
  };
  it('recolours and re-positions only that track', () => {
    const ins = insertCaptionsCommand([cue('a', 0, 1), cue('b', 1, 1)])!;
    const r0 = ins.apply(seeded(), ctx)!;
    const trackId = ins.result!.trackId;
    expect(captionTracks(r0.project).map((x) => x.id)).toEqual([trackId]);
    const r1 = styleCaptionsCommand(trackId, { color: RED, position: 'top' }).apply(r0.project, ctx)!;
    const cap = r1.project.tracks.overlay.find((x) => x.id === trackId)!.elements;
    expect(cap.every((e) => e.type === 'text' && e.style!.color === RED && e.transform!.y < 0 && e.origin === 'user')).toBe(true);
    expect(r1.project.tracks.overlay.find((x) => x.id === 'overlay-9')!.elements[0]).toEqual(other);
    expect(r1.targets).toEqual(['caption-1', 'caption-2']);
    expect(styleCaptionsCommand('overlay-9', { color: RED }).apply(r0.project, ctx)).toBeNull();
  });
  it('is one undo entry', () => {
    const t = session();
    const ins = insertCaptionsCommand([cue('a', 0, 1), cue('b', 1, 1)])!;
    t.run(ins);
    t.run(styleCaptionsCommand(ins.result!.trackId, { color: GREEN }));
    t.undo();
    const els = t.project.tracks.overlay[0]!.elements;
    expect(els.every((e) => e.type === 'text' && e.style!.color === WHITE)).toBe(true);
    expect(t.m.canUndo).toBe(true);
  });
});
