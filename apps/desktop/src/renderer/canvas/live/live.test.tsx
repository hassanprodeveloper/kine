import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReactFlowProvider } from '@xyflow/react';
import { kineStore } from '../../store';
import { nodeTypes } from '../nodeTypes';
import { RootCanvas } from '../RootCanvas';
import { deriveEdges, edgeClass, edgeTypes, isActiveEdge, KINE_EDGE } from './edges';
import { CANVAS_FLOW_PROPS, dragProps, MAX_ZOOM, MIN_ZOOM, openingViewProps, RESET_ZOOM, setOpeningViewport } from './flow';
import { NodePorts, PORTS } from './ports';

describe('canvas flow props (C1, C4)', () => {
  it('zooms 10% to 400% and fits without animation', () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([0.1, 4]);
    expect(CANVAS_FLOW_PROPS).toMatchObject({ minZoom: 0.1, maxZoom: 4, fitView: true, fitViewOptions: { duration: 0 } });
  });

  it('a drag on the empty canvas selects (marquee) instead of panning', () => {
    expect(CANVAS_FLOW_PROPS).toMatchObject({ selectionOnDrag: true, panOnDrag: false, nodesConnectable: false });
  });
});

describe('canvas tools (S2-T19)', () => {
  it('Select drags the marquee, Hand pans with the left button', () => {
    expect(dragProps('select')).toEqual({ selectionOnDrag: true, panOnDrag: false });
    expect(dragProps('hand')).toEqual({ selectionOnDrag: false, panOnDrag: true });
  });

  it('the zoom value resets to 100% (C1)', () => {
    expect(RESET_ZOOM).toBe(1);
  });

  it('the real app fits to content; only a fixture viewport overrides the opening view', () => {
    expect(openingViewProps()).toEqual({ fitView: true });
    setOpeningViewport({ x: 60, y: 80, zoom: 1 });
    expect(openingViewProps()).toEqual({ fitView: false, defaultViewport: { x: 60, y: 80, zoom: 1 } });
    setOpeningViewport(null);
    expect(openingViewProps()).toEqual({ fitView: true });
  });
});

describe('canvas surface', () => {
  it('the empty root canvas is a k-canvas surface', () => {
    kineStore.setState((s) => ({ entities: { ...s.entities, nodes: {} } }));
    expect(renderToStaticMarkup(<RootCanvas projectId="p" />)).toMatch(/class="k-canvas"/);
  });
});

const n = (type: string, canvas = 'root') => ({ type, canvas });

describe('pipeline edges (canvas-nodes.md)', () => {
  const entities = {
    '01idea': n('idea'),
    '02script': n('script'),
    '03sheetA': n('sheet'),
    '04sheetB': n('sheet'),
    '05scenesOld': n('scenes'),
    '06scenes': n('scenes'),
    '07shots1': n('shots'),
    '08style': n('style'),
    '09shot': n('shot', 'scene:s1'),
  };

  it('joins Idea to Script, Script to Scenes and every Sheet, and the newest Scenes to every Shots node', () => {
    const ids = deriveEdges(entities).map((e) => e.id);
    expect(ids.sort()).toEqual(
      ['01idea->02script', '02script->03sheetA', '02script->04sheetB', '02script->05scenesOld', '02script->06scenes', '06scenes->07shots1'].sort(),
    );
    expect(deriveEdges(entities).every((e) => e.type === KINE_EDGE)).toBe(true);
    expect(edgeTypes[KINE_EDGE]).toBeDefined();
  });

  it('draws nothing without a Script node and never touches Style or scene-canvas nodes', () => {
    expect(deriveEdges({ a: n('sheet'), b: n('idea') })).toEqual([]);
    expect(deriveEdges(entities).some((e) => e.source === '08style' || e.target === '08style' || e.target === '09shot')).toBe(false);
  });

  it('keeps the same array while the edge set is unchanged (a node move does not re-render edges)', () => {
    const first = deriveEdges(entities);
    expect(deriveEdges({ ...entities, '02script': { ...n('script'), x: 99 } }, first)).toBe(first);
    expect(deriveEdges({ ...entities, '10sheet': n('sheet') }, first)).not.toBe(first);
  });
});

describe('active edge (C3)', () => {
  it('is active when it leaves the selected node or touches a running node', () => {
    expect(isActiveEdge(true, false, false)).toBe(true);
    expect(isActiveEdge(false, true, false)).toBe(true);
    expect(isActiveEdge(false, false, true)).toBe(true);
    expect(isActiveEdge(false, false, false)).toBe(false);
  });
  it('uses k-edge, plus k-edge--active when active', () => {
    expect([edgeClass(false), edgeClass(true)]).toEqual(['k-edge', 'k-edge k-edge--active']);
  });
});

describe('node ports', () => {
  it('follow the canvas-nodes.md table', () => {
    expect(PORTS).toEqual({
      idea: { in: false, out: true },
      script: { in: true, out: true },
      sheet: { in: true, out: false },
      scenes: { in: true, out: true },
      shots: { in: true, out: true },
    });
  });
  it('render invisible edge anchors on the header line; the visible k-handle is the node frame\'s own', () => {
    const html = renderToStaticMarkup(
      <ReactFlowProvider>
        <NodePorts ports={{ in: true, out: true }} />
      </ReactFlowProvider>,
    );
    expect(html).toContain('data-port="in"');
    expect(html).toContain('data-port="out"');
    expect(html).not.toContain('k-handle');
    expect(html).toMatch(/top:22px[^"]*opacity:0/);
  });
  it('wrap the node types that have ports, and leave the fallback bare', () => {
    expect(nodeTypes['script']?.displayName).toMatch(/^Ported\(/);
    expect(nodeTypes['style']?.displayName ?? '').not.toMatch(/^Ported/);
  });
});
