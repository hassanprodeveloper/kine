// Mask definitions registry. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/registry.ts and types.ts, cut to defaults, activity and canvas drawing (A-E7-8: no handles, snapping or param-update code; no icons or ParamDefinition lists, the UI is E7-T03b).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorMask } from '@kine/schema';
import type { Stage } from '../render/geometry';
import type { TextCanvasContext } from '../render/text/layout';
import type { MaskBox, MaskCtx } from './geometry';

export type MaskType = EditorMask['type'];
/** The params of the mask with type `T` (the schema declares the six box types as one union member, so `Extract` on `type` does not work). */
export type MaskParamsByType<T extends MaskType> = EditorMask extends infer M ? (M extends { type: infer U; params: infer P } ? ([T] extends [U] ? P : never) : never) : never;

/** What the text mask needs beyond the canvas: a context to measure on (default: the shared 1 x 1 context). */
export interface MaskDrawEnv {
  measureCtx?: TextCanvasContext;
}

export interface MaskDefinition<T extends MaskType = MaskType> {
  type: T;
  name: string;
  /** Upstream default values; `elementSize` (box pixels) makes box shapes square, as upstream does. */
  defaultParams(elementSize?: MaskBox): MaskParamsByType<T>;
  /** False: the mask is not applied and the element shows fully (upstream isActive). */
  isActive?(params: MaskParamsByType<T>): boolean;
  /** Fill the mask shape in white in box pixels (origin at the box top-left); `stage` scales reference lengths. */
  drawMask(ctx: MaskCtx, params: MaskParamsByType<T>, box: MaskBox, stage: Stage, env?: MaskDrawEnv): void;
  /** Stroke the outline (strokeWidth > 0) with strokeAlign, in box pixels. */
  drawStroke(ctx: MaskCtx, params: MaskParamsByType<T>, box: MaskBox, stage: Stage, env?: MaskDrawEnv): void;
}

export class MasksRegistry {
  private readonly map = new Map<MaskType, MaskDefinition>();

  register<T extends MaskType>(definition: MaskDefinition<T>): void {
    if (this.map.has(definition.type)) throw new Error(`mask ${definition.type} registered twice`);
    this.map.set(definition.type, definition as unknown as MaskDefinition);
  }

  get<T extends MaskType>(type: T): MaskDefinition<T> {
    const d = this.map.get(type);
    if (d === undefined) throw new Error(`no mask definition for ${type}`);
    return d as unknown as MaskDefinition<T>;
  }

  getAll(): MaskDefinition[] {
    return [...this.map.values()];
  }
}
