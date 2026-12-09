import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeRig, type Rig } from '../media/export-test-rig';
import { selectedTakes } from '../media/export-scope';
import { planAssembly, readAssemblyRows } from './assemble';

let rig: Rig;
beforeEach(() => {
  rig = makeRig();
  rig.addShot({ scene: 'A', sceneKey: 'a1', shot: 'a1', shotKey: 'a0', take: 3 });
  rig.addShot({ scene: 'B', sceneKey: 'a0', shot: 'x', shotKey: 'a1', take: 2 });
  rig.addShot({ scene: 'B', sceneKey: 'a0', shot: 'y', shotKey: 'a0', take: 1 });
  rig.addShot({ scene: 'B', sceneKey: 'a0', shot: 'z', shotKey: 'a2', take: null });
});
afterEach(() => rig.dispose());

const sql = (q: string, ...a: unknown[]) => rig.open.tx((tx) => void tx.sqlite.prepare(q).run(...a));
const plan = () => rig.open.tx((tx) => planAssembly(readAssemblyRows(tx.sqlite)));
const rows = () => rig.open.tx((tx) => readAssemblyRows(tx.sqlite));

describe('planAssembly', () => {
  it('orders scenes then shots by key and numbers them', () => {
    const r = plan();
    expect(r.entries.map((e) => [e.sceneNo, e.shotNo, e.takeNo, e.shotId])).toEqual([[1, 1, 1, 'y'], [1, 2, 2, 'x'], [2, 1, 3, 'a1']]);
  });
  it('skips a shot with no selected take; later shots keep their numbers', () => {
    sql("UPDATE shot SET order_key = '0' WHERE id = 'z'");
    sql("UPDATE shot SET order_key = 'a3' WHERE id = 'x'");
    const r = plan();
    expect(r.skipped).toEqual([{ sceneId: 'B', sceneNo: 1, sceneTitle: 'Untitled scene', shotId: 'z', shotNo: 1, durationMs: 4000 }]);
    expect(r.entries.map((e) => [e.shotId, e.shotNo])).toEqual([['y', 2], ['x', 3], ['a1', 1]]);
  });
  it('skips a deleted card', () => {
    sql('UPDATE card SET deleted_at = 5 WHERE id = ?', 'c-x');
    const r = plan();
    expect(r.entries.map((e) => e.shotId)).toEqual(['y', 'a1']);
    expect(r.skipped.map((s) => s.shotId)).toEqual(['x', 'z']);
  });
  it('skips a deleted take', () => {
    sql('UPDATE take SET deleted_at = 5 WHERE id = ?', 't-x');
    expect(plan().skipped.map((s) => s.shotId)).toEqual(['x', 'z']);
  });
  it('skips a not-ready asset', () => {
    sql("UPDATE asset SET state = 'pending' WHERE id = ?", 'a-y');
    const r = plan();
    expect(r.entries.map((e) => e.shotId)).toEqual(['x', 'a1']);
    expect(r.skipped.map((s) => s.shotId)).toEqual(['y', 'z']);
  });
  it('gives one skip for a shot with only non-video cards', () => {
    sql("UPDATE card SET kind = 'keyframe_start' WHERE id = ?", 'c-x');
    sql("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c2','n1','keyframe_end','x')");
    expect(plan().skipped.filter((s) => s.shotId === 'x')).toHaveLength(1);
  });
  it('duration: asset ms wins, else shot seconds', () => {
    sql('UPDATE asset SET duration_ms = 2500 WHERE id = ?', 'a-y');
    sql('UPDATE asset SET duration_ms = NULL WHERE id = ?', 'a-x');
    const d = Object.fromEntries(plan().entries.map((e) => [e.shotId, e.durationMs]));
    expect(d).toMatchObject({ y: 2500, x: 4000 });
  });
  it('title: null or blank slugline is Untitled scene', () => {
    const base = rows()[0]!;
    const mk = (slug: string | null) => planAssembly([{ ...base, sceneSlugline: slug, cardId: null, cardKind: null }]).skipped;
    expect(mk(null)).toHaveLength(1);
    const full = (slug: string | null) =>
      planAssembly([{ ...base, sceneSlugline: slug, cardKind: 'shot_video', cardDeletedAt: null, takeId: 't', takeNumber: 1, takeDeletedAt: null, assetId: 'a', assetState: 'ready', assetDurationMs: 1000 }]).entries[0]!.sceneTitle;
    expect(full(null)).toBe('Untitled scene');
    expect(full('   ')).toBe('Untitled scene');
    expect(full('  INT. LAB  ')).toBe('INT. LAB');
  });
  it('is pure: shuffled input, same result, input unchanged', () => {
    const input = rows();
    const copy = structuredClone(input);
    const shuffled = [...input].reverse();
    expect(planAssembly(shuffled)).toEqual(planAssembly(input));
    expect(input).toEqual(copy);
  });
  it('parity with the export scope', () => {
    const got = plan();
    const ref = rig.open.tx((tx) => selectedTakes(tx.sqlite, { kind: 'project' }));
    expect(got.entries.map((e) => [e.shotId, e.takeId, e.assetId, e.durationMs])).toEqual(
      ref.entries.map((e) => [e.shotId, e.takeId, e.assetId, Math.round(e.durationSec * 1000)]),
    );
    expect(got.skipped.map((s) => s.shotId)).toEqual(ref.skipped.map((s) => s.shotId));
  });
});
