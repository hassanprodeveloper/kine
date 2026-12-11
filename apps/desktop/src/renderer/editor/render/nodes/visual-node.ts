// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/visual-node.ts, cut to timing, transform, opacity, effects and masks (Kine name startTime for timeOffset; retime, blend and animations dropped, E5/E7).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorEffect, EditorMask, EditorTransform } from '@kine/schema';
import { BaseNode } from './base-node';

export interface VisualNodeParams {
  /** Ticks, all on the timeline. */
  startTime: number;
  duration: number;
  trimStart: number;
  /** Playback rate of a video (E5-T04a); absent reads as 1. */
  rate?: number;
  transform: EditorTransform;
  opacity: number;
  /** Absent reads as none (E7-T02b). */
  effects?: EditorEffect[];
  /** Absent reads as none; only `masks[0]` is drawn (E7-T03a, A-E7-8). */
  masks?: EditorMask[];
  elementId: string;
  trackId: string;
}

export interface ResolvedVisualNodeState {
  /** Ticks into the source. */
  localTime: number;
}

export abstract class VisualNode<
  Params extends VisualNodeParams = VisualNodeParams,
  Resolved extends ResolvedVisualNodeState = ResolvedVisualNodeState,
> extends BaseNode<Params, Resolved> {}
