// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/root-node.ts, unchanged.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { BaseNode } from './base-node';

export interface RootNodeParams {
  /** Ticks. */
  duration: number;
}

export class RootNode extends BaseNode<RootNodeParams> {
  get duration(): number {
    return this.params.duration ?? 0;
  }
}
