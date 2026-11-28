import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { kineStore } from '../store';
import { ShotCardView, cardIdForNode, parseSeconds, toneForAttempt } from '../nodes/ShotCardNode';
import { ShotsNodeView } from '../nodes/ShotsNode';
import { seedScene, toSceneNodes } from './SceneCanvas';

describe('toSceneNodes', () => {
  const entities = {
    a: { type: 'shot', canvas: 'scene:s1', x: 0, y: 0 },
    b: { type: 'shot', canvas: 'scene:s1', x: 360, y: 0 },
    c: { type: 'shot', canvas: 'scene:s2', x: 0, y: 0 },
    d: { type: 'shots', canvas: 'root', x: 0, y: 0 },
  };
  it('keeps this scene only, with data = { id }', () => {
    const nodes = toSceneNodes(entities, 's1');
    expect(nodes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(nodes[1]).toMatchObject({ type: 'shot', position: { x: 360, y: 0 }, data: { id: 'b' } });
  });
  it('keeps an unchanged node object', () => {
    const first = toSceneNodes(entities, 's1');
    const next = toSceneNodes({ ...entities, b: { ...entities.b, x: 720 } }, 's1', first);
    expect(next[0]).toBe(first[0]);
    expect(next[1]).not.toBe(first[1]);
  });
  it('seeds a scene snapshot into the store without dropping other rows', () => {
    kineStore.setState((s) => ({ entities: { ...s.entities, shots: { z: { id: 'z' } } } }));
    seedScene({ nodes: [], shots: [{ id: 'a', scene_id: 's1' }], cards: [], takes: [], attempts: [] } as never);
    expect(Object.keys(kineStore.getState().entities['shots']!).sort()).toEqual(['a', 'z']);
  });
});

describe('shot card', () => {
  it('finds a card by node id from one cached index per cards map', () => {
    const cards = { c1: { node_id: 'n1' }, c2: { node_id: 'n2' } };
    expect([cardIdForNode(cards, 'n2'), cardIdForNode(cards, 'n9'), cardIdForNode(undefined, 'n1')]).toEqual(['c2', null, null]);
    // A changed map (new identity) is re-indexed.
    expect(cardIdForNode({ ...cards, c3: { node_id: 'n3' } }, 'n3')).toBe('c3');
  });
  it('parses durations', () => {
    expect([parseSeconds('4'), parseSeconds(' 12.5 '), parseSeconds(''), parseSeconds('x'), parseSeconds('-1')]).toEqual([4, 12.5, 'invalid', 'invalid', 'invalid']);
  });
  it('maps attempt states to tones', () => {
    expect([toneForAttempt('ready'), toneForAttempt('failed'), toneForAttempt('paused'), toneForAttempt('generating'), toneForAttempt('waiting')]).toEqual(['success', 'danger', 'warning', 'accent', 'neutral']);
  });
  const props = { folder: 'SH01', prompt: 'p', duration: '4', dirty: false, takeState: undefined, busy: false, error: null, canGenerate: true, onPrompt: () => undefined, onDuration: () => undefined, onSave: () => undefined, onGenerate: () => undefined };
  it('disables Save until edited and Generate while edited', () => {
    expect(renderToStaticMarkup(<ShotCardView {...props} />)).toMatch(/<button[^>]*disabled=""[^>]*>Save shot<\/button>/);
    const dirty = renderToStaticMarkup(<ShotCardView {...props} dirty />);
    expect(dirty).toMatch(/<button[^>]*>Save shot<\/button>/);
    expect(dirty).not.toMatch(/<button[^>]*disabled=""[^>]*>Save shot<\/button>/);
    expect(dirty).toMatch(/<button[^>]*disabled=""[^>]*><svg[^>]*>.*?<\/svg>Generate<\/button>/s);
  });
  it('draws a shot without a card yet as the design "Not generated" video card', () => {
    const html = renderToStaticMarkup(<ShotCardView {...props} />);
    expect(html).toContain('<div class="k-vcard k-vcard--empty">');
    expect(html).toContain('<span class="k-vcard__id">SH01</span>');
    expect(html).toMatch(/<span class="k-badge" data-testid="card-badge"><svg[^>]*>.*?<\/svg>Not generated<\/span>/s);
  });
  it('shows the shots node entry', () => {
    const html = renderToStaticMarkup(<ShotsNodeView state="ready" slugline="INT. ROOM" onOpen={() => undefined} />);
    expect(html).toContain('Open shots');
    expect(html).toContain('INT. ROOM');
    expect(html).toMatch(/^<div class="k-node" data-testid="shots-node"><div class="k-node__head">/);
  });
  it('renders the shots node header only below 40% zoom (C7)', () => {
    const html = renderToStaticMarkup(<ShotsNodeView state="ready" slugline="INT. ROOM" lod onOpen={() => undefined} />);
    expect(html).toContain('k-node__title');
    expect(html).not.toContain('INT. ROOM');
    expect(html).not.toContain('Open shots');
  });
});
