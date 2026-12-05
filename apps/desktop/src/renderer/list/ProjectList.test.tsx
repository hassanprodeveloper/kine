import { describe, expect, it } from 'vitest';
import { createKineStore, kineStore, select, setView } from '../store';
import { buildList, listRows } from './ProjectList';

const entities = {
  scenes: { sB: { order_key: 'b', slugline: 'INT. B', approved_at: null }, sA: { order_key: 'a', slugline: 'INT. A', approved_at: 1 } },
  shots: {
    h2: { scene_id: 'sA', order_key: 'b', status: 'draft_spec', model_id: null },
    h1: { scene_id: 'sA', order_key: 'a', status: 'ready_to_generate', model_id: 'm1' },
  },
  cards: { c1: { shot_id: 'h1', kind: 'shot_video', selected_take_id: 't1' } },
  takes: { t1: { number: 2 } },
} as never;

describe('project list (PL-43)', () => {
  it('follows script order and reads status, take and model from the snapshot', () => {
    const list = buildList({ entities });
    expect(list.map((s) => s.id)).toEqual(['sA', 'sB']);
    expect(list[0]!.shots.map((s) => s.id)).toEqual(['h1', 'h2']);
    expect(list[0]!.shots[0]).toMatchObject({ status: 'ready to generate', model: 'm1', cardId: 'c1', take: 'Take 2' });
    expect(list[0]!.shots[1]).toMatchObject({ cardId: null, take: null });
  });

  it('the view switch toggles and stays in the store', () => {
    const store = createKineStore();
    expect(store.getState().ui.view).toBe('canvas');
    setView('list', store);
    expect(store.getState().ui.view).toBe('list');
    setView('canvas', store);
    expect(store.getState().ui.view).toBe('canvas');
  });

  it('a scene row opens the scene panel and a shot row the card panel, with no command', () => {
    const store = createKineStore();
    select({ kind: 'scene', id: 'sA' }, store);
    expect(store.getState().ui.rightPanel).toBe('scene');
    select({ kind: 'card', id: 'c1' }, store);
    expect(store.getState().ui.rightPanel).toBe('inspector');
  });
});

describe('row clicks', () => {
  it('listRows gives a scene row and shot rows (no card: disabled) whose id and kind select the right panel; no command is involved', () => {
    const rows = listRows(buildList({ entities }));
    expect(rows.map((r) => [r.id, r.kind, r.disabled])).toEqual([['sA', 'scene', false], ['c1', 'card', false], ['h2', 'card', true], ['sB', 'scene', false]]);
    expect(rows[2]!.cells).toEqual(['SH02', 'draft spec', '—', '—']);
    select({ kind: rows[0]!.kind, id: rows[0]!.id });
    expect(kineStore.getState().ui).toMatchObject({ selection: { kind: 'scene', id: 'sA' }, rightPanel: 'scene' });
    select({ kind: rows[1]!.kind, id: rows[1]!.id });
    expect(kineStore.getState().ui).toMatchObject({ selection: { kind: 'card', id: 'c1' }, rightPanel: 'inspector' });
  });
});
