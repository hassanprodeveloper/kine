// Edges (canvas-nodes.md): cubic curves, 1.5px border-strong (k-edge); brand-mark when active (k-edge--active).
import type { ReactNode } from 'react';

export interface Point {
  x: number;
  y: number;
}

/** The reference curve: both control points on the horizontal midpoint, at the source and target heights. */
export function edgePath(from: Point, to: Point): string {
  const mx = (from.x + to.x) / 2;
  return `M${from.x} ${from.y} C ${mx} ${from.y}, ${mx} ${to.y}, ${to.x} ${to.y}`;
}

export interface EdgeProps {
  from: Point;
  to: Point;
  /** Touches a selected or running node. */
  active?: boolean;
  /** Planned target (Film → Video editor). */
  dashed?: boolean;
  id?: string;
}

export function Edge({ from, to, active = false, dashed = false, id }: EdgeProps) {
  return (
    <path
      className={active ? 'k-edge k-edge--active' : 'k-edge'}
      d={edgePath(from, to)}
      strokeDasharray={dashed ? '5 5' : undefined}
      data-edge={id}
      data-active={active}
    />
  );
}

// Kept: `R/fixtures/CanvasFullPipeline.tsx` renders EdgeLayer for the static canvas screen diff (C-14).
/** The SVG layer the edges are drawn in, under the nodes (reference/canvas-full-pipeline.html). */
export function EdgeLayer({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return (
    <svg
      style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'visible', pointerEvents: 'none' }}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
