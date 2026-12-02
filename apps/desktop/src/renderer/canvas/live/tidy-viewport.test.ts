import { describe, expect, it } from 'vitest';
import { tidyViewport, type TidyNode } from './tidy-viewport';

const n = (id: string, type: string, x: number): TidyNode => ({ id, type, x, y: 10, w: 100, h: 40 });
const nodes = [n('s', 'scenes', 500), n('e', 'elements', 300), n('i', 'idea', 0), n('sc', 'script', 100)];
const base = { nodes, zoom: 1, maxZoom: 4 };

describe('tidyViewport', () => {
  it('centres a selected node', () => expect(tidyViewport({ ...base, selection: { kind: 'node', id: 'e' } })).toEqual({ x: 350, y: 30, zoom: 1 }));
  it('a card goes to its node', () =>
    expect(tidyViewport({ ...base, selection: { kind: 'card', id: 'c' }, cardNodeId: () => 'sc' })).toEqual({ x: 150, y: 30, zoom: 1 }));
  it('a scene goes to the Scenes node', () => expect(tidyViewport({ ...base, selection: { kind: 'scene', id: 'x' } })?.x).toBe(550));
  it('an element goes to the Elements node', () => expect(tidyViewport({ ...base, selection: { kind: 'element', id: 'x' } })?.x).toBe(350));
  it('nothing selected: Idea, else Script, else first in pipeline order', () => {
    expect(tidyViewport({ ...base, selection: null })?.x).toBe(50);
    expect(tidyViewport({ ...base, nodes: nodes.filter((x) => x.type !== 'idea'), selection: null })?.x).toBe(150);
    expect(tidyViewport({ ...base, nodes: [nodes[0]!, nodes[1]!], selection: null })?.x).toBe(350);
  });
  it('clamps the zoom', () => {
    expect(tidyViewport({ ...base, zoom: 0.4, selection: null })?.zoom).toBe(0.7);
    expect(tidyViewport({ ...base, zoom: 2, selection: null })?.zoom).toBe(2);
    expect(tidyViewport({ ...base, zoom: 9, selection: null })?.zoom).toBe(4);
  });
  it('empty canvas gives null', () => expect(tidyViewport({ ...base, nodes: [], selection: null })).toBeNull());
});
