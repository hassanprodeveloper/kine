import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReactFlowProvider } from '@xyflow/react';
import { kineStore } from '../../store';
import { nodeTypes } from '../nodeTypes';
import { RootCanvas } from '../RootCanvas';
import { deriveEdges, edgeClass, edgeTypes, isActiveEdge, KINE_EDGE } from './edges';
import { CANVAS_FLOW_PROPS, MAX_ZOOM, MIN_ZOOM, openingViewProps, RESET_ZOOM, setOpeningViewport } from './flow';
import { NodePorts, PORTS, RowPort } from './ports';

describe('canvas flow props (C1, C4)', () => {
  it('zooms 10% to 400% and fits without animation', () => {
    expect([MIN_ZOOM, MAX_ZOOM]).toEqual([0.1, 4]);
    expect(CANVAS_FLOW_PROPS).toMatchObject({ minZoom: 0.1, maxZoom: 4, fitView: true, fitViewOptions: { duration: 0 } });
  });

  it('renders only the visible elements (C1, R10 performance budget)', () => {
    expect(CANVAS_FLOW_PROPS.onlyRenderVisibleElements).toBe(true);
  });

  it('a drag on the empty canvas pans; no marquee; Shift adds; scroll pans; pinch and ⌘/Ctrl+scroll zoom (DL-72)', () => {
    expect(CANVAS_FLOW_PROPS).toMatchObject({
      panOnDrag: true, selectionOnDrag: false, selectionKeyCode: null, multiSelectionKeyCode: 'Shift',
      panOnScroll: true, zoomOnPinch: true, zoomActivationKeyCode: ['Meta', 'Control'], nodesConnectable: false,
    });
  });
});

describe('canvas tools (S2-T19)', () => {
  it('the zoom value resets to 100% (C1)', () => {
    expect(RESET_ZOOM).toBe(1);
  });

  it('the real app fits to content; only a fixture viewport overrides the opening view', () => {
    expect(openingViewProps()).toEqual({ fitView: true });
    setOpeningViewport({ x: 60, y: 80, zoom: 1 });
    expect(openingViewProps()).toEqual({ fitView: false, onlyRenderVisibleElements: false, defaultViewport: { x: 60, y: 80, zoom: 1 } });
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
    '07shots2': n('shots'),
    '08style': n('style'),
    '09shot': n('shot', 'scene:s1'),
  };
  const scenes = { sceneA: { shots_node_id: '07shots1' }, sceneB: { shots_node_id: '07shots2' }, sceneC: { shots_node_id: null } };
  const withFilm = { ...entities, '10film': n('film'), '11editor': n('editor') };

  it('joins Idea to Script', () => {
    expect(deriveEdges(entities, [], scenes).map((e) => e.id)).toContain('01idea->02script');
  });
  it('joins Script to every Scenes node', () => {
    const ids = deriveEdges(entities, [], scenes).map((e) => e.id);
    expect(ids).toContain('02script->05scenesOld');
    expect(ids).toContain('02script->06scenes');
  });
  it('joins Script to every Sheet', () => {
    const ids = deriveEdges(entities, [], scenes).map((e) => e.id);
    expect(ids).toContain('02script->03sheetA');
    expect(ids).toContain('02script->04sheetB');
  });
  it('leaves each Shots node from its own Scenes row handle (the scene id), on the newest Scenes node', () => {
    const rows = deriveEdges(entities, [], scenes).filter((e) => e.source === '06scenes');
    expect(rows.map((e) => [e.sourceHandle, e.target])).toEqual([
      ['sceneA', '07shots1'],
      ['sceneB', '07shots2'],
    ]);
  });
  it('wires no Sheet to Shots (W2)', () => {
    const edges = deriveEdges(withFilm, [], scenes);
    const sheets = new Set(['03sheetA', '04sheetB']);
    expect(edges.some((e) => sheets.has(e.source) && e.target.startsWith('07shots'))).toBe(false);
    expect(edges.some((e) => sheets.has(e.target) && e.source.startsWith('07shots'))).toBe(false);
  });
  it('joins every Shots node to Film and Film to the Video editor, dashed (needs those nodes)', () => {
    expect(deriveEdges(entities, [], scenes).some((e) => e.target === '10film' || e.target === '11editor')).toBe(false);
    const edges = deriveEdges(withFilm, [], scenes);
    expect(edges.filter((e) => e.target === '10film').map((e) => e.source).sort()).toEqual(['07shots1', '07shots2']);
    const last = edges.find((e) => e.target === '11editor');
    expect(last?.source).toBe('10film');
    expect(last?.data).toEqual({ dashed: true });
    expect(edges.filter((e) => e.data !== undefined)).toHaveLength(1);
  });
  it('is all kine edges', () => {
    expect(deriveEdges(withFilm, [], scenes).every((e) => e.type === KINE_EDGE)).toBe(true);
    expect(edgeTypes[KINE_EDGE]).toBeDefined();
  });

  it('draws nothing without a Script node and never touches Style or scene-canvas nodes', () => {
    expect(deriveEdges({ a: n('sheet'), b: n('idea') })).toEqual([]);
    expect(deriveEdges(entities, [], scenes).some((e) => e.source === '08style' || e.target === '08style' || e.target === '09shot')).toBe(false);
  });

  it('keeps the same array while the edge set is unchanged (a node move does not re-render edges)', () => {
    const first = deriveEdges(entities, [], scenes);
    expect(deriveEdges({ ...entities, '02script': { ...n('script'), x: 99 } }, first, scenes)).toBe(first);
    expect(deriveEdges({ ...entities, '10sheet': n('sheet') }, first, scenes)).not.toBe(first);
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
      elements: { in: true, out: true },
      scenes: { in: true, out: false },
      shots: { in: true, out: true },
      film: { in: true, out: true },
      editor: { in: true, out: false },
    });
  });
  it('render invisible edge anchors at 50 % height; the visible k-handle is the node frame\'s own', () => {
    const html = renderToStaticMarkup(
      <ReactFlowProvider>
        <NodePorts ports={{ in: true, out: true }} />
      </ReactFlowProvider>,
    );
    expect(html).toContain('data-port="in"');
    expect(html).toContain('data-port="out"');
    expect(html).not.toContain('k-handle');
    expect(html).toMatch(/top:50%;transform:translateY\(-50%\)[^"]*opacity:0/);
  });
  it('give a Scenes row its own source handle, id = the scene id', () => {
    const html = renderToStaticMarkup(
      <ReactFlowProvider>
        <RowPort nodeId="n1" sceneId="sceneA" />
      </ReactFlowProvider>,
    );
    expect(html).toContain('data-port="row"');
    expect(html).toContain('data-handleid="sceneA"');
    expect(html).toContain('source');
  });
  it('wrap the node types that have ports, and leave the fallback bare', () => {
    expect(nodeTypes['script']?.displayName).toMatch(/^Ported\(/);
    expect(nodeTypes['style']?.displayName ?? '').not.toMatch(/^Ported/);
  });
});
