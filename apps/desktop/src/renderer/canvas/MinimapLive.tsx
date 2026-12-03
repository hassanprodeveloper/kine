// Live minimap (C9, canvas-app-view.html): the root nodes as k-minimap__node blocks marked run/ok/bad from the node
// state, the visible viewport as k-minimap__view. Dragging pans the canvas; hidden below 1100px (Minimap).
import { useReactFlow, useNodes, useViewportStore } from '@xyflow/react';
import { useKine } from '../store';
import { Minimap, type MinimapNode, type MinimapRect, type MinimapState } from './design/Minimap';

const MAP_W = 176;
const MAP_H = 112;
const PAD = 8;
// Fallback node size before React Flow has measured it.
const DEFAULT_W = 320;
const DEFAULT_H = 200;

/** Node state → mark: preparing/working run, ready ok, failed bad; the rest neutral (A-minimap-marks). */
export function minimapState(state: string | undefined): MinimapState | undefined {
  if (state === 'preparing' || state === 'working') return 'run';
  if (state === 'ready') return 'ok';
  if (state === 'failed') return 'bad';
  return undefined;
}

export interface FlowRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  state?: MinimapState | undefined;
}

export interface MinimapLayout {
  nodes: MinimapNode[];
  view: MinimapRect;
  /** Minimap pixels per canvas pixel. */
  scale: number;
}

/** Fits the node rectangles and the viewport rectangle (canvas coordinates) into the 176×112 minimap. */
export function layoutMinimap(rects: readonly FlowRect[], viewport: MinimapRect): MinimapLayout {
  const all = [...rects, { id: '', ...viewport }];
  const minX = Math.min(...all.map((r) => r.x));
  const minY = Math.min(...all.map((r) => r.y));
  const maxX = Math.max(...all.map((r) => r.x + r.width));
  const maxY = Math.max(...all.map((r) => r.y + r.height));
  const w = Math.max(maxX - minX, 1);
  const h = Math.max(maxY - minY, 1);
  const scale = Math.min((MAP_W - 2 * PAD) / w, (MAP_H - 2 * PAD) / h);
  const ox = (MAP_W - w * scale) / 2;
  const oy = (MAP_H - h * scale) / 2;
  const map = (r: MinimapRect): MinimapRect => ({
    x: ox + (r.x - minX) * scale,
    y: oy + (r.y - minY) * scale,
    width: Math.max(r.width * scale, 2),
    height: Math.max(r.height * scale, 2),
  });
  return {
    nodes: rects.map((r) => ({ id: r.id, ...map(r), ...(r.state === undefined ? {} : { state: r.state }) })),
    view: map(viewport),
    scale,
  };
}

/** Mount inside `<ReactFlow>`: it reads the React Flow nodes and viewport. */
export function MinimapLive() {
  const flow = useReactFlow();
  const nodes = useNodes();
  const [tx, ty, zoom] = useViewportStore((s) => s.transform);
  const width = useViewportStore((s) => s.width);
  const height = useViewportStore((s) => s.height);
  const stored = useKine((s) => s.entities['nodes']) as Record<string, { state?: string }> | undefined;
  const rects: FlowRect[] = nodes.map((n) => ({
    id: n.id,
    x: n.position.x,
    y: n.position.y,
    width: n.measured?.width ?? n.width ?? DEFAULT_W,
    height: n.measured?.height ?? n.height ?? DEFAULT_H,
    state: minimapState(stored?.[n.id]?.state),
  }));
  const layout = layoutMinimap(rects, { x: -tx / zoom, y: -ty / zoom, width: width / zoom, height: height / zoom });
  return (
    <Minimap
      nodes={layout.nodes}
      view={layout.view}
      onPan={(dx, dy) => {
        void flow.setViewport({ x: tx - (dx / layout.scale) * zoom, y: ty - (dy / layout.scale) * zoom, zoom }, { duration: 0 });
      }}
    />
  );
}
