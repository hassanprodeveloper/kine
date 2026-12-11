// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/image-node.ts; the image is named by the Kine asset id and loaded by image-source.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

export interface ImageNodeParams extends VisualNodeParams {
  assetId: string;
}

export class ImageNode extends VisualNode<ImageNodeParams, ResolvedVisualNodeState> {}
