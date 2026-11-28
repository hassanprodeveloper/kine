import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { kineStore } from '../../store';
import { RootCanvas } from '../RootCanvas';
import { CANVAS_FLOW_PROPS, MAX_ZOOM, MIN_ZOOM } from './flow';

describe('canvas flow props (C1, C4)', () => {
  it('zooms 10% to 400% and fits without animation', () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([0.1, 4]);
    expect(CANVAS_FLOW_PROPS).toMatchObject({ minZoom: 0.1, maxZoom: 4, fitView: true, fitViewOptions: { duration: 0 } });
  });

  it('a drag on the empty canvas selects (marquee) instead of panning', () => {
    expect(CANVAS_FLOW_PROPS).toMatchObject({ selectionOnDrag: true, panOnDrag: false, nodesConnectable: false });
  });
});

describe('canvas surface', () => {
  it('the empty root canvas is a k-canvas surface', () => {
    kineStore.setState((s) => ({ entities: { ...s.entities, nodes: {} } }));
    expect(renderToStaticMarkup(<RootCanvas projectId="p" />)).toMatch(/class="k-canvas [^"]+"/);
  });
});
