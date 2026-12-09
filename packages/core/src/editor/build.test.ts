import { describe, expect, it } from 'vitest';
import { EditorProjectSchema, emptyEditorProject, msToTicks, snapToFrame, ticksPerFrame } from '@kine/schema';
import type { AssemblyEntry, AssemblySkip } from './assemble';
import { buildAssembledProject } from './build';

const entry = (o: Partial<AssemblyEntry> & { shotId: string }): AssemblyEntry => ({
  sceneId: 'sc1', sceneNo: 1, sceneTitle: 'INT. ROOM', shotNo: 1, cardId: `c-${o.shotId}`, takeId: `t-${o.shotId}`,
  takeNo: 3, assetId: `a-${o.shotId}`, durationMs: 1000, ...o,
});

describe('buildAssembledProject', () => {
  it('empty plan gives the empty project', () => {
    expect(buildAssembledProject({ entries: [] }, 24)).toEqual(emptyEditorProject());
  });
  it('places clips back to back with names, source links and schema validity', () => {
    const p = buildAssembledProject({ entries: [entry({ shotId: 'x', shotNo: 2, durationMs: 1000 }), entry({ shotId: 'y', shotNo: 3, durationMs: 2000 })] }, 24);
    const [a, b] = p.tracks.main.elements;
    expect(a).toMatchObject({ id: 'clip-x', name: 'S001_SH02_T03', startTime: 0, duration: 120000, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId: 'a-x', type: 'video',
      source: { shotId: 'x', cardId: 'c-x', takeId: 't-x', assetId: 'a-x' } });
    expect(b!.startTime).toBe(120000);
    expect(b!.duration).toBe(240000);
    expect(EditorProjectSchema.safeParse(p).success).toBe(true);
  });
  for (const fps of [24, 25, 30] as const) {
    it(`rounds durations to frames at ${fps} fps`, () => {
      const p = buildAssembledProject({ entries: [entry({ shotId: 'x', durationMs: 1234 })] }, fps);
      const d = p.tracks.main.elements[0]!.duration;
      expect(d).toBe(snapToFrame(msToTicks(1234), fps));
      expect(d % ticksPerFrame(fps)).toBe(0);
    });
  }
  it('minimum one frame', () => {
    const p = buildAssembledProject({ entries: [entry({ shotId: 'x', durationMs: 1 })] }, 25);
    expect(p.tracks.main.elements[0]!.duration).toBe(ticksPerFrame(25));
  });
  it('one marker per scene at its first clip', () => {
    const p = buildAssembledProject({ entries: [
      entry({ shotId: 'x' }), entry({ shotId: 'y', shotNo: 2 }),
      entry({ shotId: 'z', sceneId: 'sc2', sceneNo: 2, sceneTitle: 'EXT. YARD' }),
    ] }, 24);
    expect(p.markers).toEqual([
      { id: 'scene-sc1', time: 0, label: 'S01 · INT. ROOM', sceneId: 'sc1' },
      { id: 'scene-sc2', time: 240000, label: 'S02 · EXT. YARD', sceneId: 'sc2' },
    ]);
  });
  describe('placeholders', () => {
    const skip = (o: Partial<AssemblySkip> & { shotId: string }): AssemblySkip => ({ sceneId: 'sc1', sceneNo: 1, sceneTitle: 'INT. ROOM', shotNo: 2, durationMs: 2000, ...o });
    const plan = () => ({
      entries: [entry({ shotId: 'x', shotNo: 1, durationMs: 1000 }), entry({ shotId: 'z', shotNo: 3, durationMs: 1000 })],
      skipped: [skip({ shotId: 'y', shotNo: 2 })],
    });
    it('puts a slot between two clips at its film position', () => {
      const p = buildAssembledProject(plan(), 24);
      expect(p.tracks.main.elements.map((e) => [e.id, e.type, e.startTime, e.duration])).toEqual([
        ['clip-x', 'video', 0, 120000], ['clip-y', 'placeholder', 120000, 240000], ['clip-z', 'video', 360000, 120000],
      ]);
      expect(p.tracks.main.elements[1]).toMatchObject({ name: 'S001_SH02', trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: 'y', sceneId: 'sc1' });
      expect(EditorProjectSchema.safeParse(p).success).toBe(true);
    });
    for (const fps of [24, 25, 30] as const) {
      it(`slot duration is frame-snapped at ${fps} fps`, () => {
        const p = buildAssembledProject({ entries: [], skipped: [skip({ shotId: 'y', durationMs: 1234 })] }, fps);
        const d = p.tracks.main.elements[0]!.duration;
        expect(d).toBe(snapToFrame(msToTicks(1234), fps));
        expect(d % ticksPerFrame(fps)).toBe(0);
      });
    }
    it('a scene marker counts a leading slot as a member of its scene', () => {
      const p = buildAssembledProject({ entries: [entry({ shotId: 'z', sceneId: 'sc2', sceneNo: 2, sceneTitle: 'EXT. YARD' })], skipped: [skip({ shotId: 'y', shotNo: 1 })] }, 24);
      expect(p.markers).toEqual([
        { id: 'scene-sc1', time: 0, label: 'S01 · INT. ROOM', sceneId: 'sc1' },
        { id: 'scene-sc2', time: 240000, label: 'S02 · EXT. YARD', sceneId: 'sc2' },
      ]);
    });
  });
});
