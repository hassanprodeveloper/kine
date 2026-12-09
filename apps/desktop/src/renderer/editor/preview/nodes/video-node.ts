// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/video-node.ts; File and url replaced by the Kine asset id (the decoder opens app-media://).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

export interface VideoNodeParams extends VisualNodeParams {
  assetId: string;
}

export class VideoNode extends VisualNode<VideoNodeParams, ResolvedVisualNodeState> {}
