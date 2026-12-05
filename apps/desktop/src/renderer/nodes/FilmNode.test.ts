// Film rows are derived from selected takes (W27): scene then shot order, and the key changes only with a selected take.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FilmNodeView } from '../canvas/design/FilmNodeView';
import type { Event } from '@kine/schema';
import { applyFrame } from '../store/apply-frame';
import { createKineStore } from '../store';
import { styleLabel } from './StyleDialog';
import FilmNode, { filmKey, filmView, lessonItems, lessonsKeyOf } from './FilmNode';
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

describe('Film node lessons (V13-T04)', () => {
  const ev = (seq: number, id: string, data: unknown): Event => ({ seq, ts: 1, type: 'lesson.upserted', entityId: id, data });
  const P = 'project:01JZZZZZZZZZZZZZZZZZZZZZZZ' as const;
  const row = { take_id: null, text: 'Keep it red.', status: 'proposed', category: 'composition', scope_kind: 'film', scope_id: null, model_id: null, card_kind: null, evidence_count: 1, applied_count: 0, regress_count: 0, created_at: 1, updated_at: 1, last_applied_at: null };
  const proposed = (store: ReturnType<typeof createKineStore>) => lessonItems(lessonsKeyOf(store.getState())).filter((l) => l.status === 'proposed').length;

  it('the proposed count follows lesson.upserted frames without a remount', () => {
    const store = createKineStore();
    expect(proposed(store)).toBe(0);
    applyFrame(store, { stream: P, fromSeq: 1, toSeq: 1, events: [ev(1, 'L1', row)] });
    expect(proposed(store)).toBe(1);
    applyFrame(store, { stream: P, fromSeq: 2, toSeq: 2, events: [ev(2, 'L1', { status: 'approved', updated_at: 2 })] });
    expect(proposed(store)).toBe(0);
    expect(lessonItems(lessonsKeyOf(store.getState()))[0]).toMatchObject({ id: 'L1', status: 'approved', scopeKind: 'film', evidenceCount: 1 });
    applyFrame(store, { stream: P, fromSeq: 3, toSeq: 3, events: [ev(3, 'L1', { status: 'retired' })] });
    expect(lessonItems(lessonsKeyOf(store.getState()))[0]!.status).toBe('retired');
  });
});

describe('Film node Preferences button (V3-T11)', () => {
  const view = (extra: object) => renderToStaticMarkup(createElement(FilmNodeView, { sub: '', badge: { tone: 'brand', icon: 'loader', label: 'In progress' }, rows: [], onEditBrief: () => undefined, ...extra }));
  it('sits after Edit brief when onPreferences is given, and is absent otherwise', () => {
    const h = view({ onPreferences: () => undefined });
    expect(h).toMatch(/Edit brief<\/button><button[^>]*>Preferences<\/button>/);
    expect(view({})).not.toContain('Preferences');
  });
});

describe('Film node style state (V3-T12)', () => {
  it('draws the label and a Style button', () => {
    const v = filmView(data(base()), 'p');
    const h = renderToStaticMarkup(createElement(FilmNodeView, { ...v, onEditBrief: () => undefined, style: { label: styleLabel({ version: 2 }), onOpen: () => undefined } }));
    expect(h).toContain('Style: Locked v2');
    expect(h).toContain('>Style<');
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

describe('Film node Film context button (V17-T20)', () => {
  const view = (extra: object) => renderToStaticMarkup(createElement(FilmNodeView, { sub: '', badge: { tone: 'brand', icon: 'loader', label: 'In progress' }, rows: [], onEditBrief: () => undefined, ...extra }));
  it('sits after Guide when onOpenContext is given, and is absent otherwise', () => {
    expect(view({ guide: { label: 'Guide: Basic', writing: false, onOpen: () => undefined, onOpenContext: () => undefined } })).toMatch(/>Guide<\/button><button[^>]*>Film context<\/button>/);
    expect(view({ guide: { label: 'Guide: Basic', writing: false, onOpen: () => undefined } })).not.toContain('Film context');
  });
});
