// An adjustment layer: blurs the composite below it while active. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/effect-layer-node.ts; it extends VisualNode here so resolveFrame finds it by time (no transform, trim or opacity).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

export interface EffectLayerNodeParams extends VisualNodeParams {
  effectType: 'blur';
  params: { intensity: number };
}

export class EffectLayerNode extends VisualNode<EffectLayerNodeParams, ResolvedVisualNodeState> {}
