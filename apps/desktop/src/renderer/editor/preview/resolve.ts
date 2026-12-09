// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/resolve.ts, reduced: pick the node active at a time and fill its local (source) time. No effect, mask or animation resolution.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { AnyBaseNode } from './nodes/base-node';
import { VisualNode } from './nodes/visual-node';

/** The visual node covering `time` (ticks); a boundary belongs to the later node. */
export function resolveActive(root: AnyBaseNode, time: number): VisualNode | null {
  let hit: VisualNode | null = null;
  for (const child of root.children) {
    if (!(child instanceof VisualNode)) continue;
    const { startTime, duration, trimStart } = child.params;
    if (time >= startTime && time < startTime + duration) {
      child.resolved = { localTime: trimStart + (time - startTime) };
      hit = child;
    }
  }
  return hit;
}
