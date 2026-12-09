// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/image-node.ts; only the node type. Still images on the main track draw nothing in E1 (the image loader and cache are not ported).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

export interface ImageNodeParams extends VisualNodeParams {
  assetId: string;
}

export class ImageNode extends VisualNode<ImageNodeParams, ResolvedVisualNodeState> {}
