import { describe, expect, it } from 'vitest';
import { emptyEditorProject, type EditorElement, type EditorProject, type EditorTrack } from '@kine/schema';
import { planEditorExport } from './export-plan';

const F = 5000; // ticks per frame at 24 fps
const base = { name: '', trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const };
const vid = (id: string, startTime: number, duration: number, o: Partial<Extract<EditorElement, { type: 'video' }>> = {}): EditorElement => ({
  ...base, id, type: 'video', assetId: `a-${id}`, muted: false, source: null, startTime, duration, ...o,
});
const ph = (id: string, startTime: number, duration: number): EditorElement => ({ ...base, id, type: 'placeholder', shotId: 's', sceneId: 'c', startTime, duration });
const txt = (id: string, startTime: number, duration: number, hidden = false): EditorElement => ({ ...base, id, type: 'text', content: 'x', startTime, duration, hidden });
const aud = (id: string, startTime: number, duration: number): EditorElement => ({ ...base, id, type: 'audio', assetId: 'm', muted: false, startTime, duration });
const img = (id: string, startTime: number, duration: number): EditorElement => ({ ...base, id, type: 'image', assetId: 'i', startTime, duration });
const track = (id: string, elements: EditorElement[], o: Partial<EditorTrack> = {}): EditorTrack => ({ id, name: id, muted: false, hidden: false, elements, ...o });
const doc = (main: EditorElement[], extra: { overlay?: EditorTrack[]; audio?: EditorTrack[]; main?: Partial<EditorTrack> } = {}): EditorProject => {
  const p = emptyEditorProject();
  p.tracks.main = track('main', main, extra.main);
  p.tracks.overlay = extra.overlay ?? [];
  p.tracks.audio = extra.audio ?? [];
  return p;
};
const three = () => [vid('a', 0, 10 * F), vid('b', 10 * F, 20 * F), vid('c', 30 * F, 5 * F)];

describe('planEditorExport', () => {
  it('three back-to-back clips are fast', () => {
    const p = planEditorExport(doc(three()), 24);
    expect(p.path).toBe('fast');
    expect(p.reasons).toEqual([]);
    expect(p.segments.map((s) => s.elementId)).toEqual(['a', 'b', 'c']);
    expect(p.durationTicks).toBe(35 * F);
    expect(p.durationFrames).toBe(35);
  });
  it('orders by startTime and keeps trims as inTicks', () => {
    const p = planEditorExport(doc([vid('b', 10 * F, 5 * F, { trimStart: 7 * F }), vid('a', 0, 10 * F, { trimStart: 3 * F })]), 24);
    expect(p.path).toBe('fast');
    expect(p.segments).toEqual([
      { elementId: 'a', assetId: 'a-a', startTicks: 0, inTicks: 3 * F, durationTicks: 10 * F },
      { elementId: 'b', assetId: 'a-b', startTicks: 10 * F, inTicks: 7 * F, durationTicks: 5 * F },
    ]);
  });
  it('visible text on overlay: overlay + text', () => {
    const p = planEditorExport(doc(three(), { overlay: [track('o', [txt('t', 0, 5 * F)])] }), 24);
    expect(p.path).toBe('render');
    expect(p.reasons).toEqual(['overlay', 'text']);
  });
  it('a captioned project renders, with reason text (E8-T02b)', () => {
    const caption = (n: number, startTime: number): EditorElement => ({ ...txt(`caption-${n}`, startTime, 5 * F), name: `Caption ${n}`, origin: 'user' });
    const p = planEditorExport(doc(three(), { overlay: [track('captions', [caption(1, 0), caption(2, 5 * F)], { name: 'Captions' })] }), 24);
    expect(p.path).toBe('render');
    expect(p.reasons).toContain('text');
  });
  it('hidden overlay element or hidden track stays fast', () => {
    expect(planEditorExport(doc(three(), { overlay: [track('o', [txt('t', 0, 5 * F, true)])] }), 24).path).toBe('fast');
    expect(planEditorExport(doc(three(), { overlay: [track('o', [txt('t', 0, 5 * F)], { hidden: true })] }), 24).path).toBe('fast');
  });
  it('audio element: audio_track', () => {
    const p = planEditorExport(doc(three(), { audio: [track('au', [aud('m', 0, 5 * F)])] }), 24);
    expect(p.reasons).toEqual(['audio_track']);
  });
  it('image on main: image', () => {
    expect(planEditorExport(doc([vid('a', 0, 5 * F), img('i', 5 * F, 5 * F)]), 24).reasons).toEqual(['image']);
  });
  it('muted clip or muted main track: muted', () => {
    expect(planEditorExport(doc([vid('a', 0, 5 * F, { muted: true })]), 24).reasons).toEqual(['muted']);
    expect(planEditorExport(doc(three(), { main: { muted: true } }), 24).reasons).toEqual(['muted']);
  });
  it('placeholder between clips, or late start: gap', () => {
    expect(planEditorExport(doc([vid('a', 0, 5 * F), ph('p', 5 * F, 5 * F), vid('b', 10 * F, 5 * F)]), 24).reasons).toEqual(['gap']);
    expect(planEditorExport(doc([vid('a', 2 * F, 5 * F)]), 24).reasons).toEqual(['gap']);
  });
  it('hidden middle clip is a gap and not a segment', () => {
    const p = planEditorExport(doc([vid('a', 0, 5 * F), vid('b', 5 * F, 5 * F, { hidden: true }), vid('c', 10 * F, 5 * F)]), 24);
    expect(p.reasons).toEqual(['gap']);
    expect(p.segments.map((s) => s.elementId)).toEqual(['a', 'c']);
  });
  it('trailing placeholders add no duration', () => {
    const p = planEditorExport(doc([vid('a', 0, 5 * F), ph('p', 5 * F, 9 * F)]), 24);
    expect(p.durationTicks).toBe(5 * F);
    expect(p.path).toBe('fast');
  });
  it('empty project', () => {
    expect(planEditorExport(emptyEditorProject(), 24)).toEqual({ path: 'fast', reasons: [], durationTicks: 0, durationFrames: 0, segments: [] });
  });
  it('reasons are sorted in the fixed order', () => {
    const p = planEditorExport(doc([vid('a', F, 5 * F, { muted: true }), img('i', 6 * F, F)], { overlay: [track('o', [txt('t', 0, F)])], audio: [track('au', [aud('m', 0, F)])] }), 24);
    expect(p.reasons).toEqual(['overlay', 'audio_track', 'image', 'text', 'muted', 'gap']);
  });
  it('200 random cut-only documents: duration is the sum, no overlaps', () => {
    let s = 12345;
    const rnd = (n: number) => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s % n);
    for (let k = 0; k < 200; k++) {
      let t = 0;
      const els: EditorElement[] = [];
      for (let i = 0, n = 1 + rnd(8); i < n; i++) {
        const d = (1 + rnd(100)) * F;
        els.push(vid(`e${i}`, t, d, { trimStart: rnd(50) * F }));
        t += d;
      }
      const p = planEditorExport(doc(els.reverse()), 24);
      expect(p.path).toBe('fast');
      expect(p.durationTicks).toBe(p.segments.reduce((a, x) => a + x.durationTicks, 0));
      p.segments.forEach((x, i) => i > 0 && expect(x.startTicks).toBeGreaterThanOrEqual(p.segments[i - 1]!.startTicks + p.segments[i - 1]!.durationTicks));
    }
  });
  describe('transform reason (A-E6-1)', () => {
    const id = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 };
    const stk = (idv: string): EditorElement => ({ ...base, id: idv, type: 'sticker', stickerId: 'shapes:star', startTime: 0, duration: 10 * F });
    it('identity transform and opacity 1 stay fast', () => {
      const p = planEditorExport(doc([vid('a', 0, 10 * F, { transform: id, opacity: 1 })]), 24);
      expect(p.path).toBe('fast');
      expect(p.reasons).toEqual([]);
    });
    it('a moved or translucent main video adds transform', () => {
      expect(planEditorExport(doc([vid('a', 0, 10 * F, { transform: { ...id, x: 10 } })]), 24)).toMatchObject({ path: 'render', reasons: ['transform'] });
      expect(planEditorExport(doc([vid('a', 0, 10 * F, { opacity: 0.5 })]), 24)).toMatchObject({ path: 'render', reasons: ['transform'] });
    });
    it('a sticker on an overlay adds overlay only', () => {
      const p = planEditorExport(doc([vid('a', 0, 10 * F)], { overlay: [track('o', [stk('s')])] }), 24);
      expect(p.reasons).toEqual(['overlay']);
    });
    it('reason order is stable', () => {
      const p = planEditorExport(doc([vid('a', 0, 10 * F, { opacity: 0.5, muted: true })], { overlay: [track('o', [txt('t', 0, 5 * F)])] }), 24);
      expect(p.reasons).toEqual(['overlay', 'text', 'transform', 'muted']);
    });
  });
  it('retime, volume and sourceAudio:false each flip a cut-only timeline to render, once, in order', () => {
    const r = planEditorExport(doc([vid('a', 0, 10 * F, { retime: { rate: 2 }, volume: -6, sourceAudio: false })]), 24);
    expect(r.path).toBe('render');
    expect(r.reasons).toEqual(['retime', 'volume', 'muted']);
    expect(planEditorExport(doc([vid('a', 0, 10 * F, { retime: { rate: 2 } })]), 24).reasons).toEqual(['retime']);
    expect(planEditorExport(doc([vid('a', 0, 10 * F, { volume: 3 })]), 24).reasons).toEqual(['volume']);
    expect(planEditorExport(doc([vid('a', 0, 10 * F, { sourceAudio: false })]), 24).reasons).toEqual(['muted']);
  });
  it('an audio element with retime adds retime', () => {
    const a = { ...aud('m', 0, 10 * F), retime: { rate: 0.5 } } as EditorElement;
    const p = planEditorExport(doc([vid('a', 0, 10 * F)], { audio: [track('au', [a])] }), 24);
    expect(p.reasons).toEqual(['audio_track', 'retime']);
  });
  it('volume 0 and rate 1 stay fast', () => {
    const p = planEditorExport(doc([vid('a', 0, 10 * F, { volume: 0, retime: { rate: 1 } })]), 24);
    expect(p.path).toBe('fast');
    expect(p.reasons).toEqual([]);
  });
  describe('E7 reasons (A-E7-4)', () => {
    const blur = { id: 'fx', type: 'blur' as const, params: { intensity: 10 }, enabled: true };
    const effEl = (id: string, startTime: number, duration: number): EditorElement => ({ ...base, id, type: 'effect', effectType: 'blur', params: { intensity: 5 }, startTime, duration });
    const key = { id: 'k', time: 0, value: 1, segmentToNext: 'linear' as const, tangentMode: 'auto' as const };
    it('an enabled effect on a main clip adds effect only', () => {
      const r = planEditorExport(doc([vid('a', 0, 10 * F, { effects: [blur] })]), 24);
      expect([r.path, r.reasons]).toEqual(['render', ['effect']]);
    });
    it('a disabled effect adds nothing', () => {
      const r = planEditorExport(doc([vid('a', 0, 10 * F, { effects: [{ ...blur, enabled: false }] })]), 24);
      expect([r.path, r.reasons]).toEqual(['fast', []]);
    });
    it('an effect element on an overlay adds effect (with overlay)', () => {
      const r = planEditorExport(doc([vid('a', 0, 10 * F)], { overlay: [track('o', [effEl('e', 0, 10 * F)])] }), 24);
      expect(r.reasons).toEqual(['overlay', 'effect']);
    });
    it('a hidden effect element adds nothing', () => {
      const r = planEditorExport(doc([vid('a', 0, 10 * F)], { overlay: [track('o', [{ ...effEl('e', 0, 10 * F), hidden: true }])] }), 24);
      expect(r.reasons).toEqual([]);
    });
    it('a mask adds mask; an animation adds animation', () => {
      const mask = { id: 'm', type: 'ellipse' as const, params: { feather: 0, inverted: false, strokeColor: '#ffffff', strokeWidth: 0, strokeAlign: 'center' as const, centerX: 0, centerY: 0, width: 1, height: 1, rotation: 0, scale: 1 } };
      expect(planEditorExport(doc([vid('a', 0, 10 * F, { masks: [mask] })]), 24).reasons).toEqual(['mask']);
      expect(planEditorExport(doc([vid('a', 0, 10 * F, { animations: { opacity: { keys: [key] } } })]), 24).reasons).toEqual(['animation']);
      expect(planEditorExport(doc([vid('a', 0, 10 * F, { animations: {} })]), 24).reasons).toEqual([]);
    });
    it('background adds background unless it is black colour', () => {
      const withBg = (background: EditorProject['background']) => ({ ...doc(three()), background });
      expect(planEditorExport(withBg({ type: 'color', color: '#000000' }), 24).path).toBe('fast');
      expect(planEditorExport(withBg({ type: 'color', color: '#101010' }), 24).reasons).toEqual(['background']);
      expect(planEditorExport(withBg({ type: 'blur', intensity: 10 }), 24).reasons).toEqual(['background']);
    });
    it('orders volume, effect, mask, animation, background, muted', () => {
      const p = doc([vid('a', 0, 10 * F, { volume: -6, sourceAudio: false, effects: [blur], animations: { opacity: { keys: [key] } } })]);
      p.background = { type: 'blur', intensity: 10 };
      expect(planEditorExport(p, 24).reasons).toEqual(['volume', 'effect', 'animation', 'background', 'muted']);
    });
  });
});
