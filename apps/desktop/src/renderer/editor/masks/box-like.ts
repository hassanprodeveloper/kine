// Shared box-mask geometry and defaults. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/box-like.ts (getDefaultBaseMaskParams, getStrokeOffset, getDefaultSquareMaskParams, getBoxLikeGeometry); the param lists, interaction and param-update code are not ported (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorMask } from '@kine/schema';
import { WHITE } from '../render/graphics/params';
import { stageScale, type Stage } from '../render/geometry';
import { DEFAULT_SHAPE_MASK_SHORT_SIDE_RATIO, MIN_MASK_DIMENSION, type MaskBox, type MaskCtx } from './geometry';
import type { MaskDefinition, MaskParamsByType } from './registry';

export type BaseMaskParams = Pick<MaskParamsByType<'split'>, 'feather' | 'inverted' | 'strokeColor' | 'strokeWidth' | 'strokeAlign'>;
export type BoxMaskParams = MaskParamsByType<'rectangle'>;
export type BoxMaskType = Extract<EditorMask['type'], 'cinematic-bars' | 'rectangle' | 'ellipse' | 'heart' | 'diamond' | 'star'>;

export function defaultBaseMaskParams(): BaseMaskParams {
  return { feather: 0, inverted: false, strokeColor: WHITE, strokeWidth: 0, strokeAlign: 'center' };
}

/** Half the stroke width, signed by alignment, in the unit of `strokeWidth`. */
export function strokeOffset(a: Pick<BaseMaskParams, 'strokeAlign' | 'strokeWidth'>): number {
  if (a.strokeAlign === 'inside') return -(a.strokeWidth / 2);
  if (a.strokeAlign === 'outside') return a.strokeWidth / 2;
  return 0;
}

export function defaultSquareMaskParams(elementSize?: MaskBox): BoxMaskParams {
  const w = Math.abs(elementSize?.width ?? 0);
  const h = Math.abs(elementSize?.height ?? 0);
  const short = Math.min(w, h);
  const side = short > 0 ? short * DEFAULT_SHAPE_MASK_SHORT_SIDE_RATIO : 0;
  return {
    ...defaultBaseMaskParams(),
    centerX: 0,
    centerY: 0,
    width: w > 0 ? side / w : DEFAULT_SHAPE_MASK_SHORT_SIDE_RATIO,
    height: h > 0 ? side / h : DEFAULT_SHAPE_MASK_SHORT_SIDE_RATIO,
    rotation: 0,
    scale: 1,
  };
}

export interface BoxGeometry {
  centerX: number;
  centerY: number;
  /** Half sizes. */
  halfWidth: number;
  halfHeight: number;
  rotationRad: number;
}

export function boxLikeGeometry(params: BoxMaskParams, box: MaskBox): BoxGeometry {
  return {
    centerX: box.width / 2 + params.centerX * box.width,
    centerY: box.height / 2 + params.centerY * box.height,
    halfWidth: (Math.max(params.width, MIN_MASK_DIMENSION) * box.width) / 2,
    halfHeight: (Math.max(params.height, MIN_MASK_DIMENSION) * box.height) / 2,
    rotationRad: (params.rotation * Math.PI) / 180,
  };
}

export type TraceBox = (ctx: MaskCtx, g: BoxGeometry) => void;

/** A mask whose shape is one closed path inside a centred, rotated box (rectangle, ellipse, heart, diamond, star, cinematic bars). */
export function defineBoxMask<T extends BoxMaskType>(a: {
  type: T;
  name: string;
  trace: TraceBox;
  defaultParams?: (elementSize?: MaskBox) => BoxMaskParams;
  geometry?: (params: BoxMaskParams, box: MaskBox) => BoxGeometry;
}): MaskDefinition<T> {
  const geometry = a.geometry ?? boxLikeGeometry;
  return {
    type: a.type,
    name: a.name,
    defaultParams: (a.defaultParams ?? defaultSquareMaskParams) as MaskDefinition<T>['defaultParams'],
    drawMask(ctx, p, box) {
      const params = p as BoxMaskParams;
      a.trace(ctx, geometry(params, box));
      ctx.fillStyle = WHITE;
      ctx.fill();
    },
    drawStroke(ctx, p, box, stage: Stage) {
      const params = p as BoxMaskParams;
      const k = stageScale(stage.height);
      const g = geometry(params, box);
      const offset = strokeOffset({ strokeAlign: params.strokeAlign, strokeWidth: params.strokeWidth * k });
      a.trace(ctx, { ...g, halfWidth: Math.max(1, g.halfWidth + offset), halfHeight: Math.max(1, g.halfHeight + offset) });
      ctx.strokeStyle = params.strokeColor;
      ctx.lineWidth = params.strokeWidth * k;
      ctx.stroke();
    },
  };
}
