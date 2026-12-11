import { EditorProjectSchema, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { int, pickOf, prng, randomProject } from './gen.test-util';
import { batchCommand, createCommandManager } from './manager';
import { emptyEditorProject } from '@kine/schema';
import { deleteCommand } from '../timeline/ops/delete';
import type { Command, EditContext } from './types';

const ctx = (selectedIds: string[] = []): EditContext => ({ fps: 24, currentTime: 0, selectedIds });
const mainIds = (p: EditorProject) => p.tracks.main.elements.map((e) => e.id);
/** A test-local move-like command: shifts one main element in time. */
const shift = (id: string, by: number, selection?: string[]): Command => ({
  label: `Shift ${id}`,
  apply(project) {
    const t = project.tracks.main.elements.find((e) => e.id === id);
    if (t === undefined) return null;
    const p = structuredClone(project);
    p.tracks.main.elements.find((e) => e.id === id)!.startTime += by;
    return selection === undefined ? { project: p, targets: [id] } : { project: p, targets: [id], selection };
  },
});
function setup(seed = 1) {
  const r = prng(seed);
  let project = randomProject(r);
  while (project.tracks.main.elements.filter((e) => e.type !== 'placeholder').length < 2) project = randomProject(r);
  const m = createCommandManager(() => project);
  const set = (x: { project: EditorProject } | false | null) => {
    if (x) project = x.project;
    return x;
  };
  return { r, m, set, get: () => project };
}

describe('command manager (E3-T01b, A-E3-2)', () => {
  it('matches a reference stack model over generated execute/undo/redo sequences', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { r, m, set, get } = setup(seed);
      const ids = get().tracks.main.elements.filter((e) => e.type !== 'placeholder').map((e) => e.id);
      const undo: EditorProject[] = [];
      let redo: EditorProject[] = [];
      for (let i = 0; i < 30; i++) {
        const op = int(r, 3);
        if (op === 0) {
          const before = get();
          const res = set(m.execute(shift(pickOf(r, ids), 1000 * (1 + int(r, 9))), ctx()));
          if (res) {
            undo.push(before);
            redo = [];
          }
        } else if (op === 1) {
          const prev = undo.pop();
          const cur = get();
          const res = set(m.undo());
          expect(res === null, `seed ${seed} undo null`).toBe(prev === undefined);
          if (prev !== undefined) {
            redo.push(cur);
            expect(get()).toEqual(prev);
          }
        } else {
          const next = redo.pop();
          const cur = get();
          const res = set(m.redo());
          expect(res === null).toBe(next === undefined);
          if (next !== undefined) {
            undo.push(cur);
            expect(get()).toEqual(next);
          }
        }
        expect(m.canUndo).toBe(undo.length > 0);
        expect(m.canRedo).toBe(redo.length > 0);
        expect(EditorProjectSchema.safeParse(get()).success).toBe(true);
      }
    }
  });
  it('undo then redo is identity', () => {
    const { m, set, get } = setup(5);
    const id = mainIds(get()).find((i) => get().tracks.main.elements.find((e) => e.id === i)!.type !== 'placeholder')!;
    set(m.execute(shift(id, 5000), ctx()));
    const after = structuredClone(get());
    set(m.undo());
    set(m.redo());
    expect(get()).toEqual(after);
  });
  it('a new execute clears redo', () => {
    const { m, set, get } = setup(6);
    const id = get().tracks.main.elements.find((e) => e.type !== 'placeholder')!.id;
    set(m.execute(shift(id, 1000), ctx()));
    set(m.undo());
    expect(m.canRedo).toBe(true);
    set(m.execute(shift(id, 2000), ctx()));
    expect(m.canRedo).toBe(false);
    expect(m.redo()).toBeNull();
  });
  it('origin flips only on targets and never on placeholders', () => {
    const { m, set, get } = setup(8);
    const p = structuredClone(get());
    p.tracks.main.elements = p.tracks.main.elements.filter((e) => e.type !== 'placeholder');
    const [a, b] = p.tracks.main.elements;
    const ph = { type: 'placeholder' as const, id: 'ph', name: 'ph', startTime: 900000, duration: 1000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const, shotId: 's', sceneId: 'c' };
    p.tracks.main.elements.push(ph);
    const m2 = createCommandManager(() => p);
    const cmd: Command = { label: 'x', apply: (pr) => ({ project: { ...pr, tracks: { ...pr.tracks, main: { ...pr.tracks.main, elements: pr.tracks.main.elements.map((e) => ({ ...e, startTime: e.startTime + 1000 })) } } }, targets: [a!.id, 'ph'] }) };
    const res = m2.execute(cmd, ctx());
    expect(res).not.toBe(false);
    const els = (res as { project: EditorProject }).project.tracks.main.elements;
    expect(els.find((e) => e.id === a!.id)!.origin).toBe('user');
    expect(els.find((e) => e.id === b!.id)!.origin).toBe(b!.origin);
    expect(els.find((e) => e.id === 'ph')!.origin).toBe('auto');
    void m; void set;
  });
  it('a null apply records nothing', () => {
    const { m } = setup(9);
    expect(m.execute({ label: 'n', apply: () => null }, ctx())).toBe(false);
    expect(m.canUndo).toBe(false);
  });
  it('selection is restored on undo only for commands that set one', () => {
    const { m, set, get } = setup(10);
    const [a, b] = get().tracks.main.elements.filter((e) => e.type !== 'placeholder');
    set(m.execute(shift(a!.id, 1000), ctx(['old'])));
    expect(m.undo()).not.toHaveProperty('selection');
    set(m.redo());
    set(m.undo());
    const withSel = m.execute(shift(b!.id, 1000, [b!.id]), ctx(['prev']));
    expect(withSel && withSel.selection).toEqual([b!.id]);
    set(withSel);
    expect(m.undo()?.selection).toEqual(['prev']);
    expect(m.redo()?.selection).toEqual([b!.id]);
  });
  it('batch makes one entry; labels follow the stacks; clear empties both', () => {
    const { m, set, get } = setup(11);
    const [a, b] = get().tracks.main.elements.filter((e) => e.type !== 'placeholder');
    const start = structuredClone(get());
    set(m.batch([shift(a!.id, 1000), shift(b!.id, 2000)], ctx(), 'Shift two'));
    expect(m.undoLabel).toBe('Shift two');
    set(m.undo());
    expect(get()).toEqual(start);
    expect(m.canUndo).toBe(false);
    expect(m.redoLabel).toBe('Shift two');
    m.clear();
    expect(m.canRedo).toBe(false);
    expect(batchCommand([{ label: 'n', apply: () => null }]).apply(start, ctx())).toBeNull();
  });
  it('undo keeps an auto change made to another element in between', () => {
    const { m, set, get } = setup(12);
    const [a, b] = get().tracks.main.elements.filter((e) => e.type !== 'placeholder');
    set(m.execute(shift(a!.id, 1000), ctx()));
    const p = structuredClone(get());
    p.tracks.main.elements.find((e) => e.id === b!.id)!.startTime += 7000;
    set({ project: p });
    set(m.undo());
    expect(get().tracks.main.elements.find((e) => e.id === b!.id)!.startTime).toBe(b!.startTime + 7000);
    expect(get().tracks.main.elements.find((e) => e.id === a!.id)!.startTime).toBe(a!.startTime);
  });
});

describe('ripple mode (E3-T03b, A-E3-9)', () => {
  const clip = (id: string, startTime: number) => ({ type: 'video' as const, id, name: id, startTime, duration: 50000, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto' as const, assetId: `a-${id}`, source: null });
  const film = (): EditorProject => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [clip('c1', 0), clip('c2', 50000), clip('c3', 100000)];
    return p;
  };
  const starts = (p: EditorProject) => p.tracks.main.elements.map((e) => `${e.id}@${e.startTime}`);
  it('delete with ripple closes the gap in one entry; undo restores both', () => {
    let project = film();
    const m = createCommandManager(() => project);
    m.rippleEnabled = true;
    const a = m.execute(deleteCommand(), ctx(['c2']));
    expect(a).not.toBe(false);
    project = (a as { project: EditorProject }).project;
    expect(starts(project)).toEqual(['c1@0', 'c3@50000']);
    expect(project.tracks.main.elements[1]!.origin).toBe('auto');
    project = m.undo()!.project;
    expect(starts(project)).toEqual(['c1@0', 'c2@50000', 'c3@100000']);
    project = m.redo()!.project;
    expect(starts(project)).toEqual(['c1@0', 'c3@50000']);
  });
  it('ripple off leaves the gap', () => {
    let project = film();
    const m = createCommandManager(() => project);
    project = (m.execute(deleteCommand(), ctx(['c2'])) as { project: EditorProject }).project;
    expect(starts(project)).toEqual(['c1@0', 'c3@100000']);
  });
});
