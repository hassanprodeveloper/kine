import { describe, expect, it } from 'vitest';
import { EditorProjectSchema, type EditorElement, type EditorProject } from '@kine/schema';
import type { AssemblyEntry, AssemblySkip } from './assemble';
import { buildAssembledProject } from './build';
import { reconcile, rebuildDiff } from './reconcile';

const D = 120000; // 1000 ms at any fps
const entry = (shotId: string, o: Partial<AssemblyEntry> = {}): AssemblyEntry => ({
  sceneId: 'sc1', sceneNo: 1, sceneTitle: 'INT. ROOM', shotNo: 1, cardId: `c-${shotId}`, takeId: `t-${shotId}`,
  takeNo: 1, assetId: `a-${shotId}`, durationMs: 1000, ...o, shotId,
});
const plan = (...e: AssemblyEntry[]) => ({ entries: e });
const skip = (shotId: string, o: Partial<AssemblySkip> = {}): AssemblySkip => ({ sceneId: 'sc1', sceneNo: 1, sceneTitle: 'INT. ROOM', shotNo: 1, durationMs: 1000, ...o, shotId });
const planS = (entries: AssemblyEntry[], ...skipped: AssemblySkip[]) => ({ entries, skipped });
const main = (p: EditorProject) => p.tracks.main.elements;
const byId = (p: EditorProject, id: string) => main(p).find((e) => e.id === id)!;
const starts = (p: EditorProject) => main(p).map((e) => [e.id, e.startTime]);
const base = () => buildAssembledProject(plan(entry('x'), entry('y'), entry('z')), 24);
const edit = (p: EditorProject, id: string, patch: Record<string, unknown>): EditorProject => ({
  ...p, tracks: { ...p.tracks, main: { ...p.tracks.main, elements: main(p).map((e) => (e.id === id ? ({ ...e, ...patch } as EditorElement) : e)) } },
});
const userClip = (p: EditorProject, id: string, patch: Record<string, unknown> = {}) => edit(p, id, { origin: 'user', trimStart: 6000, duration: D - 6000, startTime: D + 30000, ...patch });
const run = (project: EditorProject, pl: { entries: AssemblyEntry[]; skipped?: AssemblySkip[] }, accept: string[] = []) => reconcile({ project, plan: pl, fps: 24, accept });

describe('reconcile (auto clips)', () => {
  it('no difference gives no changes', () => {
    const r = run(base(), plan(entry('x'), entry('y'), entry('z')));
    expect(r.changes).toEqual([]);
    expect(r.offers).toEqual([]);
    expect(r.project).toEqual(base());
  });
  it('inserts a new entry between two clips and ripples later auto clips', () => {
    const r = run(base(), plan(entry('x'), entry('n'), entry('y'), entry('z')));
    expect(r.changes).toEqual([
      { kind: 'insert', elementId: 'clip-n', name: 'S001_SH01_T01' },
      { kind: 'move', elementId: 'clip-y', name: 'S001_SH01_T01' },
      { kind: 'move', elementId: 'clip-z', name: 'S001_SH01_T01' },
    ]);
    expect(starts(r.project)).toEqual([['clip-x', 0], ['clip-n', D], ['clip-y', 2 * D], ['clip-z', 3 * D]]);
    expect(byId(r.project, 'clip-n')).toMatchObject({ origin: 'auto', source: { shotId: 'n', cardId: 'c-n', takeId: 't-n', assetId: 'a-n' } });
    expect(EditorProjectSchema.safeParse(r.project).success).toBe(true);
  });
  it('a swapped take replaces auto media in place and resets trims', () => {
    const p = edit(base(), 'clip-y', { trimStart: 3000, duration: D - 3000 });
    const r = run(p, plan(entry('x'), entry('y', { takeId: 't2', assetId: 'a2', takeNo: 2, durationMs: 2000 }), entry('z')));
    expect(r.changes.filter((c) => c.kind !== 'move')).toEqual([{ kind: 'replace', elementId: 'clip-y', name: 'S001_SH01_T02' }]);
    expect(byId(r.project, 'clip-y')).toMatchObject({ assetId: 'a2', source: { takeId: 't2', assetId: 'a2' }, name: 'S001_SH01_T02', duration: 2 * D, trimStart: 0, trimEnd: 0, startTime: D });
    expect(byId(r.project, 'clip-z').startTime).toBe(3 * D);
  });
  it('a deleted shot removes its auto clip and later ones close the gap', () => {
    const r = run(base(), plan(entry('x'), entry('z')));
    expect(r.changes.map((c) => [c.kind, c.elementId])).toEqual([['remove', 'clip-y'], ['move', 'clip-z']]);
    expect(starts(r.project)).toEqual([['clip-x', 0], ['clip-z', D]]);
  });
  it('reordered shots move auto clips', () => {
    const r = run(base(), plan(entry('z'), entry('x'), entry('y')));
    expect(starts(r.project)).toEqual([['clip-z', 0], ['clip-x', D], ['clip-y', 2 * D]]);
    expect(r.changes.every((c) => c.kind === 'move')).toBe(true);
    expect(r.changes).toHaveLength(3);
  });
  it('an auto clip that would overlap a fixed user clip jumps past it', () => {
    const p = edit(base(), 'clip-z', { origin: 'user', startTime: D + 20000 });
    const r = run(p, plan(entry('x'), entry('n'), entry('y'), entry('z')));
    // n at D would overlap z (D+20000 .. 2D+20000) so it starts at z's end
    expect(byId(r.project, 'clip-n').startTime).toBe(2 * D + 20000);
    expect(byId(r.project, 'clip-z').startTime).toBe(D + 20000);
    expect(byId(r.project, 'clip-y').startTime).toBe(3 * D + 20000);
    expect(main(r.project).map((e) => e.startTime)).toEqual([...main(r.project).map((e) => e.startTime)].sort((a, b) => a - b));
  });
  it('an id collision gives clip-<shotId>-<cardId>', () => {
    const p = base();
    p.tracks.overlay.push({ id: 'o1', name: 'o', muted: false, hidden: false, elements: [{ type: 'image', id: 'clip-n', name: 'i', startTime: 0, duration: 10, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', assetId: 'im' }] });
    const r = run(p, plan(entry('x'), entry('n'), entry('y'), entry('z')));
    expect(r.changes[0]).toMatchObject({ kind: 'insert', elementId: 'clip-n-c-n' });
  });
  it('matches by source, never by element id', () => {
    const p = edit(base(), 'clip-y', { id: 'renamed' });
    const r = run(p, plan(entry('x'), entry('y'), entry('z')));
    expect(r.changes).toEqual([]);
    expect(byId(r.project, 'renamed')).toBeTruthy();
  });
});

describe('reconcile (user clips are protected)', () => {
  const touched = (p: EditorProject) => userClip(p, 'clip-y');
  const keepsUser = (p: EditorProject, r: ReturnType<typeof run>) => {
    expect(byId(r.project, 'clip-y')).toEqual(byId(p, 'clip-y'));
  };
  it('survives a swap byte-identical with one swap offer', () => {
    const p = touched(base());
    const r = run(p, plan(entry('x'), entry('y', { takeId: 't2', assetId: 'a2', takeNo: 2 }), entry('z')));
    keepsUser(p, r);
    expect(r.offers).toEqual([{ id: 'swap:clip-y:t2', kind: 'swap', elementId: 'clip-y', name: 'S001_SH01_T01', newName: 'S001_SH01_T02' }]);
    expect(r.changes.some((c) => c.elementId === 'clip-y')).toBe(false);
  });
  it('survives a delete byte-identical with one remove offer', () => {
    const p = touched(base());
    const r = run(p, plan(entry('x'), entry('z')));
    keepsUser(p, r);
    expect(r.offers).toEqual([{ id: 'remove:clip-y', kind: 'remove', elementId: 'clip-y', name: 'S001_SH01_T01', newName: null }]);
    expect(r.changes.some((c) => c.elementId === 'clip-y')).toBe(false);
  });
  it('survives a reorder byte-identical with one move offer', () => {
    const p = touched(base());
    const r = run(p, plan(entry('x'), entry('z'), entry('y')));
    keepsUser(p, r);
    expect(r.offers.filter((o) => o.elementId === 'clip-y')).toEqual([{ id: 'move:clip-y', kind: 'move', elementId: 'clip-y', name: 'S001_SH01_T01', newName: null }]);
    expect(r.changes.some((c) => c.elementId === 'clip-y')).toBe(false);
  });
  it('unlinked elements stay untouched', () => {
    const img: EditorElement = { type: 'image', id: 'im', name: 'im', startTime: 5, duration: 10, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', assetId: 'x' };
    const p = base();
    p.tracks.main.elements.push(img);
    const r = run(p, plan(entry('z')));
    expect(byId(r.project, 'im')).toEqual(img);
  });
});

describe('reconcile (accept)', () => {
  const swapPlan = plan(entry('x'), entry('y', { takeId: 't2', assetId: 'a2', takeNo: 2, durationMs: 2000 }), entry('z'));
  it('accept swap keeps fitting trims and stays user', () => {
    const p = userClip(base(), 'clip-y', { trimEnd: 3000, duration: D - 9000 });
    const r = run(p, swapPlan, ['swap:clip-y:t2']);
    expect(r.offers).toEqual([]);
    expect(r.changes.filter((c) => c.kind !== 'move')).toEqual([{ kind: 'replace', elementId: 'clip-y', name: 'S001_SH01_T02' }]);
    expect(byId(r.project, 'clip-y')).toMatchObject({ origin: 'user', assetId: 'a2', trimStart: 6000, trimEnd: 3000, duration: 2 * D - 9000, startTime: D + 30000 });
  });
  it('accept swap resets trims that no longer fit', () => {
    const p = userClip(base(), 'clip-y', { trimStart: D, trimEnd: 0, duration: 1000 });
    const r = run(p, plan(entry('x'), entry('y', { takeId: 't2', assetId: 'a2', durationMs: 1000 }), entry('z')), ['swap:clip-y:t2']);
    expect(byId(r.project, 'clip-y')).toMatchObject({ trimStart: 0, trimEnd: 0, duration: D });
  });
  it('accept remove deletes the element', () => {
    const r = run(userClip(base(), 'clip-y'), plan(entry('x'), entry('z')), ['remove:clip-y']);
    expect(r.changes).toContainEqual({ kind: 'remove', elementId: 'clip-y', name: 'S001_SH01_T01' });
    expect(main(r.project).map((e) => e.id)).toEqual(['clip-x', 'clip-z']);
    expect(r.offers).toEqual([]);
  });
  it('accept move places the element at its plan slot, still user', () => {
    const p = userClip(base(), 'clip-y');
    const pl = plan(entry('x'), entry('z'), entry('y'));
    expect(run(p, pl).offers.map((o) => o.id)).toEqual(['move:clip-y']);
    const r = run(p, pl, ['move:clip-y']);
    expect(r.changes).toContainEqual({ kind: 'move', elementId: 'clip-y', name: 'S001_SH01_T01' });
    expect(byId(r.project, 'clip-y')).toMatchObject({ origin: 'user', startTime: 2 * D, trimStart: 6000 });
    expect(byId(r.project, 'clip-z').startTime).toBe(D);
    expect(r.offers).toEqual([]);
  });
  it('unknown accept ids are ignored', () => {
    const p = base();
    expect(run(p, plan(entry('x'), entry('y'), entry('z')), ['nope', 'swap:x:q']).changes).toEqual([]);
  });
});

describe('reconcile (tracks, markers, invariants)', () => {
  it('overlay and audio are untouched', () => {
    const p = base();
    p.tracks.audio.push({ id: 'a1', name: 'a', muted: false, hidden: false, elements: [{ type: 'audio', id: 'au', name: 'au', startTime: 0, duration: 5, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', assetId: 'm', muted: false }] });
    p.tracks.overlay.push({ id: 'o1', name: 'o', muted: false, hidden: false, elements: [] });
    const r = run(p, plan(entry('z'), entry('x')));
    expect(r.project.tracks.audio).toEqual(p.tracks.audio);
    expect(r.project.tracks.overlay).toEqual(p.tracks.overlay);
  });
  it('markers follow their scenes', () => {
    const p = base();
    p.markers.push({ id: 'free', time: 7, label: 'mine', sceneId: null });
    const pl = plan(entry('n', { sceneId: 'sc0', sceneNo: 1, sceneTitle: 'EXT. YARD' }), entry('x', { sceneNo: 2 }), entry('z', { sceneNo: 2 }));
    const r = run(p, pl);
    expect(r.project.markers).toEqual([
      { id: 'scene-sc1', time: D, label: 'S02 · INT. ROOM', sceneId: 'sc1' },
      { id: 'free', time: 7, label: 'mine', sceneId: null },
      { id: 'scene-sc0', time: 0, label: 'S01 · EXT. YARD', sceneId: 'sc0' },
    ]);
    const gone = run(p, plan());
    expect(gone.project.markers).toEqual([{ id: 'free', time: 7, label: 'mine', sceneId: null }]);
  });
  it('is idempotent, with offers', () => {
    const p = userClip(base(), 'clip-y');
    const pl = plan(entry('n'), entry('z'), entry('y', { takeId: 't2', assetId: 'a2' }), entry('x'));
    const r1 = run(p, pl);
    const r2 = run(r1.project, pl);
    expect(r2.changes).toEqual([]);
    expect(r2.project).toEqual(r1.project);
    expect(r2.offers).toEqual(r1.offers);
    expect(EditorProjectSchema.safeParse(r1.project).success).toBe(true);
  });
});

describe('rebuildDiff', () => {
  it('lists a user clip as replace or remove, keeps overlay and audio', () => {
    const p = userClip(base(), 'clip-y', { assetId: 'other' });
    p.tracks.overlay.push({ id: 'o1', name: 'o', muted: false, hidden: false, elements: [] });
    const pl = plan(entry('x'), entry('y'), entry('z'));
    const d = rebuildDiff(p, pl, 24);
    expect(d.changes).toContainEqual({ kind: 'replace', elementId: 'clip-y', name: 'S001_SH01_T01' });
    expect(d.project.tracks.overlay).toEqual(p.tracks.overlay);
    expect(d.project.tracks.main.elements).toEqual(buildAssembledProject(pl, 24).tracks.main.elements);
    const d2 = rebuildDiff(p, plan(entry('x'), entry('z')), 24);
    expect(d2.changes).toContainEqual({ kind: 'remove', elementId: 'clip-y', name: 'S001_SH01_T01' });
    expect(d2.changes).toContainEqual({ kind: 'move', elementId: 'clip-z', name: 'S001_SH01_T01' });
  });
  it('lists inserts', () => {
    expect(rebuildDiff(base(), plan(entry('x'), entry('y'), entry('z'), entry('n')), 24).changes).toEqual([{ kind: 'insert', elementId: 'clip-n', name: 'S001_SH01_T01' }]);
  });
});

describe('reconcile (placeholders)', () => {
  const e = (id: string, n: number, o: Partial<AssemblyEntry> = {}) => entry(id, { shotNo: n, ...o });
  const withSlot = () => buildAssembledProject(planS([e('x', 1), e('z', 3)], skip('y', { shotNo: 2 })), 24);
  const dur = (p: EditorProject) => main(p).reduce((m, el) => Math.max(m, el.startTime + el.duration), 0);
  it('no difference gives no changes', () => {
    const r = run(withSlot(), planS([e('x', 1), e('z', 3)], skip('y', { shotNo: 2 })));
    expect(r.changes).toEqual([]);
    expect(r.project).toEqual(withSlot());
  });
  it('inserts a slot for a skip with no linked element', () => {
    const r = run(buildAssembledProject(planS([e('x', 1), e('z', 3)]), 24), planS([e('x', 1), e('z', 3)], skip('y', { shotNo: 2 })));
    expect(r.changes[0]).toEqual({ kind: 'insert', elementId: 'clip-y', name: 'S001_SH02' });
    expect(starts(r.project)).toEqual([['clip-x', 0], ['clip-y', D], ['clip-z', 2 * D]]);
    expect(r.project.markers).toHaveLength(1);
    expect(EditorProjectSchema.safeParse(r.project).success).toBe(true);
  });
  it('a slot becomes a clip in place: same id and start, later auto elements ripple by the difference', () => {
    const r = run(withSlot(), planS([e('x', 1), e('y', 2, { durationMs: 3000 }), e('z', 3)]));
    expect(r.changes.filter((c) => c.kind !== 'move')).toEqual([{ kind: 'replace', elementId: 'clip-y', name: 'S001_SH02_T01' }]);
    expect(byId(r.project, 'clip-y')).toMatchObject({ type: 'video', startTime: D, duration: 3 * D, origin: 'auto', assetId: 'a-y' });
    expect(byId(r.project, 'clip-z').startTime).toBe(4 * D);
    expect(EditorProjectSchema.safeParse(r.project).success).toBe(true);
  });
  it('length stays stable as each skip becomes an entry (asset duration = shot duration)', () => {
    const sk = (id: string, n: number) => skip(id, { shotNo: n, durationMs: 1000 });
    let project = buildAssembledProject(planS([], sk('x', 1), sk('y', 2), sk('z', 3)), 24);
    const total = dur(project);
    expect(total).toBe(3 * D);
    const done: AssemblyEntry[] = [];
    for (const [id, n] of [['y', 2], ['z', 3], ['x', 1]] as const) {
      done.push(e(id, n, { durationMs: 1000 }));
      done.sort((a, b) => a.shotNo - b.shotNo);
      const rest = ['x', 'y', 'z'].filter((s) => !done.some((d) => d.shotId === s)).map((s) => sk(s, 'xyz'.indexOf(s) + 1));
      const r = run(project, planS([...done], ...rest));
      project = r.project;
      expect(dur(project)).toBe(total);
      expect(r.changes.filter((c) => c.kind !== 'replace')).toEqual([]);
    }
    expect(main(project).every((el) => el.type === 'video')).toBe(true);
  });
  it('an auto clip whose entry became a skip is replaced in place by a slot', () => {
    const r = run(base(), planS([e('x', 1), e('z', 3)], skip('y', { shotNo: 2 })));
    expect(r.changes).toEqual([{ kind: 'replace', elementId: 'clip-y', name: 'S001_SH02' }]);
    expect(byId(r.project, 'clip-y')).toMatchObject({ type: 'placeholder', startTime: D, shotId: 'y' });
    expect(starts(r.project)).toEqual([['clip-x', 0], ['clip-y', D], ['clip-z', 2 * D]]);
  });
  it('a slot whose shot is gone is removed and later clips close the gap', () => {
    const r = run(withSlot(), planS([e('x', 1), e('z', 3)]));
    expect(r.changes.map((c) => [c.kind, c.elementId])).toEqual([['remove', 'clip-y'], ['move', 'clip-z']]);
    expect(starts(r.project)).toEqual([['clip-x', 0], ['clip-z', D]]);
  });
  it('a user clip linked to a skipped shot gets no slot and is untouched', () => {
    const p = userClip(base(), 'clip-y');
    const r = run(p, planS([e('x', 1), e('z', 3)], skip('y', { shotNo: 2 })));
    expect(byId(r.project, 'clip-y')).toEqual(byId(p, 'clip-y'));
    expect(main(r.project).filter((el) => el.type === 'placeholder')).toEqual([]);
    expect(r.offers.map((o) => o.kind)).toEqual(['remove']);
  });
  it('a user clip next to a slot is untouched', () => {
    const p = edit(withSlot(), 'clip-z', { origin: 'user', startTime: 5 * D });
    const r = run(p, planS([e('x', 1), e('z', 3)], skip('y', { shotNo: 2 })));
    expect(byId(r.project, 'clip-z')).toEqual(byId(p, 'clip-z'));
    expect(byId(r.project, 'clip-y')).toEqual(byId(p, 'clip-y'));
  });
  it('rebuildDiff reports a slot as an insert', () => {
    const r = rebuildDiff(buildAssembledProject(planS([e('x', 1)]), 24), planS([e('x', 1)], skip('y', { shotNo: 2 })), 24);
    expect(r.changes).toEqual([{ kind: 'insert', elementId: 'clip-y', name: 'S001_SH02' }]);
  });
});

describe('reconcile (exclusions and any-track claims, A-E3-5)', () => {
  const without = (p: EditorProject, id: string): EditorProject => ({
    ...p, tracks: { ...p.tracks, main: { ...p.tracks.main, elements: main(p).filter((e) => e.id !== id) } },
  });
  const pl = () => plan(entry('x'), entry('y'), entry('z'));
  it('a deleted auto clip with its pair excluded is not re-inserted, and a second call is idempotent', () => {
    const p = { ...without(base(), 'clip-y'), excluded: [{ shotId: 'y', cardId: 'c-y' }] };
    const r = run(p, pl());
    expect(r.changes.filter((c) => c.kind === 'insert')).toEqual([]);
    expect(main(r.project).map((e) => e.id)).toEqual(['clip-x', 'clip-z']);
    expect(r.project.excluded).toEqual(p.excluded);
    expect(run(r.project, pl()).changes).toEqual([]);
  });
  it('the same pair not excluded is inserted', () => {
    const r = run(without(base(), 'clip-y'), pl());
    expect(r.changes).toContainEqual({ kind: 'insert', elementId: 'clip-y', name: 'S001_SH01_T01' });
  });
  it('a linked clip moved to an overlay track gets no insert, no offer, and stays unchanged', () => {
    const b = base();
    const moved = { ...byId(b, 'clip-y'), origin: 'user' as const };
    const p: EditorProject = {
      ...without(b, 'clip-y'),
      tracks: { ...without(b, 'clip-y').tracks, overlay: [{ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden: false, elements: [moved] }] },
    };
    const r = run(p, pl());
    expect(r.changes.filter((c) => c.kind === 'insert')).toEqual([]);
    expect(r.offers).toEqual([]);
    expect(r.project.tracks.overlay[0]!.elements[0]).toEqual(moved);
  });
  it('an excluded shot whose take goes back to generating gets no slot', () => {
    const p = { ...without(base(), 'clip-y'), excluded: [{ shotId: 'y', cardId: 'c-y' }] };
    const r = run(p, planS([entry('x'), entry('z')], skip('y')));
    expect(r.changes.filter((c) => c.kind === 'insert')).toEqual([]);
    expect(main(r.project).map((e) => e.id)).toEqual(['clip-x', 'clip-z']);
  });
  it('rebuildDiff clears exclusions', () => {
    const p = { ...without(base(), 'clip-y'), excluded: [{ shotId: 'y', cardId: 'c-y' }] };
    const d = rebuildDiff(p, pl(), 24);
    expect(d.project.excluded).toEqual([]);
    expect(d.changes).toEqual([{ kind: 'insert', elementId: 'clip-y', name: 'S001_SH01_T01' }]);
  });
});
