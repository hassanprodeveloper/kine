// Non-interactive column label ("1 · Idea (optional)"), k-stage, 30px above its column (canvas-nodes.md).
import type { ReactNode } from 'react';

// Kept: `R/fixtures/CanvasFullPipeline.tsx` renders StageLabel for the static canvas screen diff (C-14).
export function StageLabel({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div className="k-stage" style={{ position: 'absolute', left: x, top: y }}>
      {children}
    </div>
  );
}
