import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeRig, type Rig } from './export-test-rig';
import { selectedTakes } from './export-scope';

let rig: Rig;
beforeEach(() => {
  rig = makeRig();
  // film order: scene B (key a0) before scene A (key a1); scene B has shots y then x
  rig.addShot({ scene: 'A', sceneKey: 'a1', shot: 'a1', shotKey: 'a0', take: 3 });
  rig.addShot({ scene: 'B', sceneKey: 'a0', shot: 'x', shotKey: 'a1', take: 2 });
  rig.addShot({ scene: 'B', sceneKey: 'a0', shot: 'y', shotKey: 'a0', take: 1 });
  rig.addShot({ scene: 'B', sceneKey: 'a0', shot: 'z', shotKey: 'a2', take: null });
});
afterEach(() => rig.dispose());
const run = (scope: Parameters<typeof selectedTakes>[1]) => rig.open.tx((tx) => selectedTakes(tx.sqlite, scope));

describe('selectedTakes (10 §7 scope)', () => {
  it('project: scene order then shot order, current 1-based numbers, take number as T', () => {
    const r = run({ kind: 'project' });
    expect(r.entries.map((e) => [e.sceneOrder, e.shotOrder, e.takeOrder, e.shotId])).toEqual([[1, 1, 1, 'y'], [1, 2, 2, 'x'], [2, 1, 3, 'a1']]);
    expect(r.skipped).toEqual([{ sceneOrder: 1, shotOrder: 3, shotId: 'z' }]);
  });
  it('scenes: only those scenes, numbers stay film-wide', () => {
    const r = run({ kind: 'scenes', sceneIds: ['A'] });
    expect(r.entries.map((e) => [e.sceneOrder, e.shotOrder])).toEqual([[2, 1]]);
    expect(r.skipped).toEqual([]);
  });
  it('selection: explicit cards, a card without a selected take is skipped', () => {
    const r = run({ kind: 'selection', cardIds: ['c-x', 'c-z'] });
    expect(r.entries.map((e) => e.shotId)).toEqual(['x']);
    expect(r.skipped.map((s) => s.shotId)).toEqual(['z']);
  });
});
