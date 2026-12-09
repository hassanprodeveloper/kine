import { describe, expect, it } from 'vitest';
import { buildOutline, isEditorRow } from './OutlineLive';

const node = (type: string, state = 'ready') => ({ type, canvas: 'root', state });
const entities = {
  nodes: { a: node('idea'), b: node('script'), z: node('elements'), c: node('sheet'), d: node('sheet'), e: node('sheet'), f: node('scenes'), g: node('shots', 'working'), h: node('film'), i: node('editor') },
  subjects: { s1: { kind: 'character', node_id: 'c' }, s2: { kind: 'prop', node_id: 'd' }, s3: { kind: 'location', node_id: 'e' } },
  scenes: { sc1: { order_key: 'a', slugline: 'Harbour', shots_node_id: 'g', approved_at: null } },
  shots: { x1: { scene_id: 'sc1', order_key: 'a', status: 'approved' }, x2: { scene_id: 'sc1', order_key: 'b', status: 'generating' } },
};

describe('buildOutline (C8)', () => {
  it('lists the pipeline in order with click targets', () => {
    const { rows, target } = buildOutline({ entities }, null);
    expect(rows.map((r) => r.label)).toEqual(['Idea', 'Script', 'Elements', 'Scenes', 'S01 Harbour', 'Film', 'Video editor']);
    expect(target['sc1']).toBe('g');
    expect(rows.find((r) => r.id === 'sc1')?.state).toBe('run');
  });

  it('expands the selected scene into its shots, which pan to the scene Shots node', () => {
    const { rows, target } = buildOutline({ entities }, { kind: 'scene', id: 'sc1' });
    const shots = rows.filter((r) => r.depth === 2);
    expect(shots.map((r) => [r.label, r.state])).toEqual([['SH01', 'ok'], ['SH02', 'run']]);
    expect(target['x1']).toBe('g');
  });
});

describe('Video editor row (DL-134)', () => {
  it('only the editor node row opens the Editor view', () => {
    expect(isEditorRow(entities, 'i')).toBe(true);
    expect(isEditorRow(entities, 'h')).toBe(false);
    expect(isEditorRow(entities, 'sc1')).toBe(false);
  });
});
