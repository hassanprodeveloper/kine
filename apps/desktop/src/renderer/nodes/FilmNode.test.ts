// Film rows are derived from selected takes (W27): scene then shot order, and the key changes only with a selected take.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FilmNodeView } from '../canvas/design/FilmNodeView';
import FilmNode, { filmKey, filmView } from './FilmNode';
import { ExportDialog } from '../export/ExportDialog';

// No DOM: while `h.on`, `useState` is shimmed, effects do nothing and the store/bridge are stubbed, so the real FilmNode runs as a function.
const h = vi.hoisted(() => ({ on: false, slots: [] as unknown[], idx: 0, state: {} as unknown, sent: [] as unknown[] }));
vi.mock('react', async (orig) => {
  const real = await orig<typeof import('react')>();
  return {
    ...real,
    useState: (init: unknown) => {
      if (!h.on) return real.useState(init as never);
      const i = h.idx++;
      if (!(i in h.slots)) h.slots[i] = typeof init === 'function' ? (init as () => unknown)() : init;
      return [h.slots[i], (v: unknown) => { h.slots[i] = typeof v === 'function' ? (v as (x: unknown) => unknown)(h.slots[i]) : v; }];
    },
    useEffect: (fn: () => void) => { if (!h.on) real.useEffect(fn); },
    useMemo: (fn: () => unknown, deps: unknown[]) => (h.on ? fn() : real.useMemo(fn, deps)),
    useRef: (init: unknown) => (h.on ? { current: init } : real.useRef(init as never)),
  };
});
vi.mock('../store', async (orig) => {
  const real = await orig<typeof import('../store')>();
  return { ...real, useKine: (sel: (s: unknown) => unknown) => (h.on ? sel(h.state) : (real.useKine as (f: unknown) => unknown)(sel)) };
});
vi.mock('../canvas/live/lod', () => ({ useLowDetail: () => false }));
vi.mock('../kine', () => ({ getKine: () => ({ query: () => { h.sent.push('query'); return new Promise(() => undefined); }, command: () => { h.sent.push('command'); return Promise.resolve({}); } }) }));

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

describe('Film node footer (V16-T03)', () => {
  type El = { type: unknown; props: Record<string, unknown> };
  const render = (): El => {
    h.idx = 0;
    const inner = (FilmNode as unknown as { type: (p: unknown) => El }).type;
    return inner({ data: { id: 'film' }, selected: false });
  };
  const kids = (root: El): El[] => ([] as unknown[]).concat(root.props['children'] as never).filter((c): c is El => typeof c === 'object' && c !== null && 'type' in c);
  const find = (root: El, type: unknown): El | undefined => kids(root).find((c) => c.type === type);

  it('passes both export handlers, which open the Export dialog in clips or timeline mode and send nothing', () => {
    h.on = true;
    h.slots = [];
    h.sent = [];
    h.state = { entities: base(), ui: { projectId: 'p', selection: null }, app: { settings: { lastExportDir: '/Out' } } };
    try {
      const first = render();
      const view = find(first, FilmNodeView)!;
      expect(typeof view.props['onExportClips']).toBe('function');
      expect(typeof view.props['onExportTimeline']).toBe('function');
      expect(find(first, ExportDialog)).toBeUndefined();
      (view.props['onExportClips'] as () => void)();
      const clips = find(render(), ExportDialog)!;
      expect(clips.props).toMatchObject({ mode: 'clips', projectId: 'p', destination: '/Out' });
      (find(render(), FilmNodeView)!.props['onExportTimeline'] as () => void)();
      expect(find(render(), ExportDialog)!.props['mode']).toBe('timeline');
      expect(h.sent.filter((x) => x === 'command')).toEqual([]);
    } finally {
      h.on = false;
    }
  });
});

describe('Film node markup (DL-132 (5))', () => {
  it('has none of the eight setting buttons, only the two exports', () => {
    const html = renderToStaticMarkup(createElement(FilmNodeView, { ...filmView(data(base()), 'p'), id: 'f', selected: false, lod: false, onExportClips: () => undefined, onExportTimeline: () => undefined }));
    for (const name of ['Edit brief', 'Preferences', 'Style', 'Credits', 'Director review', 'Guide', 'Film context', 'Lessons']) expect(html).not.toContain(`>${name}<`);
    expect(html).toContain('Export clips');
    expect(html).toContain('Export timeline');
  });
});
