// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/visual-node.ts, cut to the timing fields a main-track clip needs (transform, effects, masks, blend, retime dropped until E3/E6).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { BaseNode } from './base-node';

export interface VisualNodeParams {
  /** Ticks, all on the timeline. */
  startTime: number;
  duration: number;
  trimStart: number;
}

export interface ResolvedVisualNodeState {
  /** Ticks into the source. */
  localTime: number;
}

export abstract class VisualNode<
  Params extends VisualNodeParams = VisualNodeParams,
  Resolved extends ResolvedVisualNodeState = ResolvedVisualNodeState,
> extends BaseNode<Params, Resolved> {}
