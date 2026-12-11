// The project background under everything (A-E7-6). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/{color-node,blur-background-node}.ts; a VisualNode here so resolveFrame finds it by time. A colour node spans the project; a blur node mirrors one main video or image element (same asset and local time).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

export type BackgroundNodeParams = VisualNodeParams &
  ({ kind: 'color'; color: string } | { kind: 'blur'; intensity: number; assetId: string; source: 'video' | 'image' });

export class BackgroundNode extends VisualNode<BackgroundNodeParams, ResolvedVisualNodeState> {}
