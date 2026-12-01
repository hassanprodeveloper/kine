// Film rows are derived from selected takes (W27): scene then shot order, and the key changes only with a selected take.
import { describe, expect, it } from 'vitest';
import { filmKey, filmView } from './FilmNode';

type E = Record<string, Record<string, unknown>>;
const base = (): E => ({
  scenes: { a: { order_key: 'a', slugline: 'One', shots_node_id: 'n1' }, b: { order_key: 'b', slugline: 'Two', shots_node_id: 'n2' }, c: { order_key: 'c', slugline: 'Three', shots_node_id: null } },
  shots: { h1: { scene_id: 'a', order_key: 'a0', duration_sec: 4 }, h2: { scene_id: 'a', order_key: 'a1', duration_sec: 6 }, h3: { scene_id: 'b', order_key: 'a0', duration_sec: 5 } },
  cards: { c1: { kind: 'shot_video', shot_id: 'h1', selected_take_id: 't1' }, c2: { kind: 'shot_video', shot_id: 'h2', selected_take_id: null }, c3: { kind: 'shot_video', shot_id: 'h3', selected_take_id: null } },
  takes: { t1: { output_asset_id: 'as1' }, t2: { output_asset_id: 'as2' } },
});
const data = (e: E) => JSON.parse(filmKey({ entities: e } as never)) as Parameters<typeof filmView>[0];

describe('Film node derivation', () => {
  it('lists the scenes with a Shots node, selected takes only, and sums up the rest', () => {
    const v = filmView(data(base()), 'p');
    expect(v.rows.map((r) => [r.no, r.meta, r.thumbs.map((t) => t.type)])).toEqual([['S01', '1 of 2 ready · 0:04', ['clip']], ['S02', 'No clips yet', ['gap']]]);
    expect(v.rows[0]!.thumbs[0]).toMatchObject({ type: 'clip', n: 1, src: expect.stringContaining('as1') });
    expect(v.sub).toBe('1 of 3 clips · 0:04');
    expect(v.badge.label).toBe('In progress');
    expect(v.more).toBe('S03 to S03 · 1 scene');
  });

  it('keeps the same key until a selected take changes', () => {
    const e = base();
    const k = filmKey({ entities: e } as never);
    (e['shots']!['h1'] as Record<string, unknown>)['prompt_override'] = 'x';
    (e['cards']!['c3'] as Record<string, unknown>)['current_take_id'] = 't2';
    expect(filmKey({ entities: e } as never)).toBe(k);
    (e['cards']!['c3'] as Record<string, unknown>)['selected_take_id'] = 't2';
    expect(filmKey({ entities: e } as never)).not.toBe(k);
  });

  it('is Ready once every shot has a selected take', () => {
    const e = base();
    (e['cards']!['c2'] as Record<string, unknown>)['selected_take_id'] = 't2';
    (e['cards']!['c3'] as Record<string, unknown>)['selected_take_id'] = 't2';
    expect(filmView(data(e), 'p').badge.label).toBe('Ready');
  });
});
