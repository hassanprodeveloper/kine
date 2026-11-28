// Shots node on the root canvas (W22, S2-T04b): the strip of the scene's video cards in shot order.
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { GenerationCard } from '../cards/GenerationCard';
import { ShotsNodeView } from '../canvas/design/ShotsNodeView';
import { kineStore } from '../store';
import { formatDuration, seedScene, selectShotsSummary, shotsCardKey } from './ShotsNode';

const NODE = 'shots-1';
const base = () => ({
  nodes: { [NODE]: { id: NODE, type: 'shots', canvas: 'root', ref_id: 'sc1' } },
  scenes: { sc0: { id: 'sc0', order_key: 'a', slugline: 'EXT. DOCK' }, sc1: { id: 'sc1', order_key: 'b', slugline: 'INT. ROOM' } },
  shots: {
    h1: { id: 'h1', scene_id: 'sc1', order_key: 'b', folder_name: 'SH02', prompt_override: 'second', duration_sec: 10, chain_prev: true, approved_at: 5 },
    h0: { id: 'h0', scene_id: 'sc1', order_key: 'a', folder_name: 'SH01', prompt_override: 'first', duration_sec: 82, chain_prev: false, approved_at: null },
    hx: { id: 'hx', scene_id: 'sc0', order_key: 'a', folder_name: 'SH01', prompt_override: 'other', duration_sec: 4 },
  },
  cards: {
    c1: { id: 'c1', kind: 'shot_video', shot_id: 'h1', node_id: 'legacy-n1', current_take_id: null, take_count: 0 },
    c0: { id: 'c0', kind: 'shot_video', shot_id: 'h0', node_id: NODE, current_take_id: null, take_count: 0 },
    cx: { id: 'cx', kind: 'shot_video', shot_id: 'hx', node_id: 'legacy-nx', current_take_id: null, take_count: 0 },
    sheet: { id: 'sheet', kind: 'sheet', shot_id: null },
  },
});

describe('Shots node strip (W22)', () => {
  beforeEach(() => kineStore.setState((s) => ({ entities: { ...s.entities, ...base(), shotsCards: {} } })));

  it('lists the scene\'s shot cards in shot order_key order, wherever the card sits', () => {
    expect(shotsCardKey(kineStore.getState(), NODE)).toBe('c0,c1');
  });

  it('starts from the snapshot shotsCards list and adds live cards it does not hold', () => {
    kineStore.setState((s) => ({ entities: { ...s.entities, shotsCards: { [NODE]: ['c1'] } } }));
    expect(shotsCardKey(kineStore.getState(), NODE)).toBe('c0,c1');
    // Before the card rows load, the snapshot order stands.
    kineStore.setState((s) => ({ entities: { ...s.entities, cards: {}, shots: {}, shotsCards: { [NODE]: ['c9', 'c8'] } } }));
    expect(shotsCardKey(kineStore.getState(), NODE)).toBe('c9,c8');
  });

  it('a Shots node without cards has an empty strip', () => {
    expect(shotsCardKey(kineStore.getState(), 'no-such-node')).toBe('');
  });

  it('summarises the header and footer: scene number and name, count, duration, approved count', () => {
    expect(selectShotsSummary(kineStore.getState(), NODE, 'c0,c1')).toEqual({ title: 'S02 · INT. ROOM', sub: '2 shots · 1:32', summary: '1 of 2 approved', allApproved: false });
    expect(formatDuration(0)).toBe('0:00');
  });

  it('seeds a scene snapshot without dropping other rows', () => {
    seedScene({ nodes: [], shots: [{ id: 'hz', scene_id: 'sc1' }], cards: [], takes: [], attempts: [] } as never);
    expect(Object.keys(kineStore.getState().entities['shots']!).sort()).toEqual(['h0', 'h1', 'hx', 'hz']);
  });

  it('renders the cards in order in the horizontally scrolling k-vstrip, a chain glyph before a chained card', () => {
    const ids = shotsCardKey(kineStore.getState(), NODE).split(',');
    const html = renderToStaticMarkup(
      <ShotsNodeView
        title="S02 · INT. ROOM"
        sub="2 shots · 1:32"
        badge={{ tone: 'neutral', icon: null, label: 'Ready' }}
        cards={[]}
        items={ids.map((id, i) => ({ key: id, chained: i === 1, card: <GenerationCard cardId={id} shotId={`SH0${i + 1}`} prompt="p" /> }))}
        summary="1 of 2 approved"
      />,
    );
    expect(html).toMatch(/^<div class="k-node k-node--shots"/);
    const strip = /<div class="k-vstrip" data-testid="shots-strip">(.*)<\/div><\/div><div class="k-node__foot">/s.exec(html)?.[1] ?? '';
    expect([...strip.matchAll(/data-card-id="([^"]+)"/g)].map((m) => m[1])).toEqual(['c0', 'c1']);
    expect(strip).toMatch(/<span class="k-vlink"><svg/);
    expect(html).toContain('<span class="k-node__sub">1 of 2 approved</span>');
  });

  it('renders the header only below 40% zoom (C7)', () => {
    const html = renderToStaticMarkup(<ShotsNodeView title="S02 · INT. ROOM" sub="0 shots · 0:00" badge={{ tone: 'neutral', icon: null, label: 'Ready' }} cards={[]} items={[]} summary="0 of 0 approved" lod />);
    expect(html).toContain('k-node__title');
    expect(html).not.toContain('k-vstrip');
  });
});
