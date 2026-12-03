// Canvas overview, k-minimap (Minimap.md; markup from reference/canvas-app-view.html), bottom-left of the canvas.
// Node blocks coloured by state, the viewport as k-minimap__view. Drag inside it to pan (C9).
// Hidden below a 1100px window width (C9).
import { useEffect, useRef, useState, type PointerEvent } from 'react';

export const MINIMAP_MIN_WINDOW = 1100;

/** k-minimap__node modifier: neutral (none), ok (ready), run (running), bad (failed). */
export type MinimapState = 'ok' | 'run' | 'bad';

export interface MinimapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MinimapNode extends MinimapRect {
  id: string;
  state?: MinimapState;
}

export interface MinimapProps {
  /** Rectangles in minimap pixels (176×112). */
  nodes: readonly MinimapNode[];
  view: MinimapRect;
  /** Pointer drag inside the minimap, in minimap pixels since the last call. */
  onPan(dx: number, dy: number): void;
}

function useWindowWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

const box = (r: MinimapRect) => ({ left: r.x, top: r.y, width: r.width, height: r.height });

export function Minimap({ nodes, view, onPan }: MinimapProps) {
  const width = useWindowWidth();
  const last = useRef<{ x: number; y: number } | null>(null);
  if (width < MINIMAP_MIN_WINDOW) return null;
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const from = last.current;
    if (from === null) return;
    last.current = { x: e.clientX, y: e.clientY };
    onPan(e.clientX - from.x, e.clientY - from.y);
  };
  const up = () => {
    last.current = null;
  };
  return (
    <div style={{ position: 'absolute', left: 16, bottom: 16, zIndex: 'var(--z-canvas-ui)' }}>
      <div className="k-minimap" aria-label="Canvas overview" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {nodes.map((n) => (
          <div key={n.id} className={n.state === undefined ? 'k-minimap__node' : `k-minimap__node k-minimap__node--${n.state}`} style={box(n)} />
        ))}
        <div className="k-minimap__view" data-minimap-view="" style={box(view)} />
      </div>
    </div>
  );
}
