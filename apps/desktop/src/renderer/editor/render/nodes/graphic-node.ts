// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/graphic-node.ts: the definition renders into a cached 512 x 512 OffscreenCanvas (keyed by definition and params); `createCanvasSurface` is inlined; params come from the animated values at the frame drawn (E7-T04a).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { DEFAULT_GRAPHIC_SOURCE_SIZE, getGraphicDefinition, resolveGraphicParams } from '../graphics';
import type { ParamValues } from '../graphics/params';
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

export interface GraphicNodeParams extends VisualNodeParams {
  definitionId: string;
  params: ParamValues;
}

/** The cache key of a graphic source: the definition and its resolved params. */
export const graphicSourceKey = (definitionId: string, resolvedParams: ParamValues): string => JSON.stringify({ definitionId, params: resolvedParams });

/** Render a definition into a fresh canvas of the default source size. */
export function renderGraphicSource(definitionId: string, params: ParamValues): OffscreenCanvas {
  const definition = getGraphicDefinition(definitionId);
  const canvas = new OffscreenCanvas(DEFAULT_GRAPHIC_SOURCE_SIZE, DEFAULT_GRAPHIC_SOURCE_SIZE);
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Failed to create graphic surface');
  definition.render({ ctx, params, width: DEFAULT_GRAPHIC_SOURCE_SIZE, height: DEFAULT_GRAPHIC_SOURCE_SIZE });
  return canvas;
}

export class GraphicNode extends VisualNode<GraphicNodeParams, ResolvedVisualNodeState> {
  private cachedKey: string | null = null;
  private cachedSource: OffscreenCanvas | null = null;

  /** The 512 x 512 source; re-rendered only when the definition or params change. */
  getSource(): OffscreenCanvas {
    const resolved = resolveGraphicParams(getGraphicDefinition(this.params.definitionId), this.animated?.params ?? this.params.params);
    const key = graphicSourceKey(this.params.definitionId, resolved);
    if (this.cachedSource && this.cachedKey === key) return this.cachedSource;
    this.cachedSource = renderGraphicSource(this.params.definitionId, resolved);
    this.cachedKey = key;
    return this.cachedSource;
  }
}
