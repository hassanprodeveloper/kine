// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/resolve.ts, reduced: every node active at a time, with its local (source) time. No effect, mask or animation resolution.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { AnyBaseNode } from './nodes/base-node';
import { sourceAt } from '../audio/retime';
import { VisualNode } from './nodes/visual-node';

/** The visual nodes covering `time` (ticks), bottom to top; a boundary belongs to the later node, the end to none. */
export function resolveFrame(root: AnyBaseNode, time: number): VisualNode[] {
  const hits: VisualNode[] = [];
  for (const child of root.children) {
    if (!(child instanceof VisualNode)) continue;
    const { startTime, duration, trimStart, rate } = child.params;
    if (time >= startTime && time < startTime + duration) {
      child.resolved = { localTime: sourceAt({ startTime, duration, trimStart, retime: rate === undefined ? undefined : { rate } }, time) };
      hits.push(child);
    }
  }
  return hits;
}
