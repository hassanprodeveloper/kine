import { EditorProjectSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { int, mutate, prng, randomProject } from './gen.test-util';
import { hexColor } from '../render/graphics/params';
import { applyPatch, diffProject, invertPatch, isEmpty } from './patch';

describe('project patches (E3-T01b, A-E3-1, A-E3-2)', () => {
  it('forward on before equals after, inverse on after equals before (200 seeded runs)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = prng(seed);
      const before = randomProject(r);
      const after = mutate(r, before);
      const patch = diffProject(before, after);
      expect(applyPatch(before, patch, 'forward'), `seed ${seed} forward`).toEqual(after);
      expect(applyPatch(after, patch, 'inverse'), `seed ${seed} inverse`).toEqual(before);
      expect(applyPatch(applyPatch(before, patch, 'forward'), patch, 'forward'), `seed ${seed} idempotent`).toEqual(after);
      expect(applyPatch(after, invertPatch(patch), 'forward')).toEqual(before);
    }
  });
  it('an empty diff is empty', () => {
    const p = randomProject(prng(7));
    expect(isEmpty(diffProject(p, structuredClone(p)))).toBe(true);
  });
  it('inverse keeps an unrelated change made in between (200 seeded runs)', () => {
    let kept = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const r = prng(seed * 7919);
      const before = randomProject(r);
      const after = mutate(r, before);
      const patch = diffProject(before, after);
      const touched = new Set(patch.elements.map((c) => c.id));
      // An auto change: one untouched element on main moves in time.
      const auto = structuredClone(after);
      const free = auto.tracks.main.elements.find((e) => !touched.has(e.id));
      if (free === undefined) continue;
      free.startTime += 1000 * (1 + int(r, 5));
      const undone = applyPatch(auto, patch, 'inverse');
      const got = undone.tracks.main.elements.find((e) => e.id === free.id);
      if (got !== undefined) {
        expect(got.startTime, `seed ${seed}`).toBe(free.startTime);
        kept++;
      }
      for (const id of touched) {
        const b = [before.tracks.main, ...before.tracks.overlay, ...before.tracks.audio].flatMap((t) => t.elements).find((e) => e.id === id);
        const u = [undone.tracks.main, ...undone.tracks.overlay, ...undone.tracks.audio].flatMap((t) => t.elements).find((e) => e.id === id);
        expect(u, `seed ${seed} ${id}`).toEqual(b);
      }
      expect(EditorProjectSchema.safeParse(undone).success, `seed ${seed} parses`).toBe(true);
    }
    expect(kept).toBeGreaterThan(50);
  });
  it('an element whose track is gone goes to main if allowed, else is dropped', () => {
    const r = prng(3);
    const before = randomProject(r);
    before.tracks.overlay = [{ id: 'ov', name: 'ov', muted: false, hidden: false, elements: [{ type: 'image', id: 'img', name: 'img', startTime: 0, duration: 1000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', assetId: 'a' }] }];
    before.tracks.audio = [{ id: 'au', name: 'au', muted: false, hidden: false, elements: [{ type: 'audio', id: 'snd', name: 'snd', startTime: 0, duration: 1000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', assetId: 'b', muted: false }] }];
    const after = structuredClone(before);
    after.tracks.overlay[0]!.elements[0]!.startTime = 5000;
    after.tracks.audio[0]!.elements[0]!.startTime = 5000;
    const patch = diffProject(before, after);
    const gone = structuredClone(before);
    gone.tracks.overlay = [];
    gone.tracks.audio = [];
    const res = applyPatch(gone, patch, 'forward');
    expect(res.tracks.main.elements.some((e) => e.id === 'img')).toBe(true);
    expect([res.tracks.main, ...res.tracks.overlay, ...res.tracks.audio].some((t) => t.elements.some((e) => e.id === 'snd'))).toBe(false);
    expect(EditorProjectSchema.safeParse(res).success).toBe(true);
  });
});

describe('project background patch (E7-T02c, A-E3-2)', () => {
  const project = () => EditorProjectSchema.parse({ version: 6, tracks: { main: { id: 'main', name: 'Main', muted: false, hidden: false, elements: [] }, overlay: [], audio: [] }, markers: [], excluded: [] });
  it('diffs, applies and inverts a background change, including set and clear', () => {
    const a = project();
    const b = { ...project(), background: { type: 'blur' as const, intensity: 10 } };
    const patch = diffProject(a, b);
    expect(isEmpty(patch)).toBe(false);
    expect(applyPatch(a, patch, 'forward').background).toEqual({ type: 'blur', intensity: 10 });
    const back = applyPatch(b, patch, 'inverse');
    expect('background' in back).toBe(false);
    expect(applyPatch(b, invertPatch(patch), 'forward')).toEqual(back);
    expect(() => EditorProjectSchema.parse(back)).not.toThrow();
  });
  it('rebases onto a project whose other ids changed', () => {
    const a = project();
    const b = { ...project(), background: { type: 'color' as const, color: hexColor(0x112233) } };
    const patch = diffProject(a, b);
    const moved = { ...project(), markers: [{ id: 'm', time: 0, label: 'x', sceneId: null }] };
    expect(applyPatch(moved, patch, 'forward')).toMatchObject({ background: { color: hexColor(0x112233) }, markers: [{ id: 'm' }] });
  });
});
