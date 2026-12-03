// Non-interactive column label ("1 · Idea (optional)"), k-stage, 30px above its column (canvas-nodes.md).
import type { ReactNode } from 'react';

export function StageLabel({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div className="k-stage" style={{ position: 'absolute', left: x, top: y }}>
      {children}
    </div>
  );
}
