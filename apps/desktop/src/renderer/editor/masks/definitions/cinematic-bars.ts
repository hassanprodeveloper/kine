// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/cinematic-bars.ts: default params, band geometry (at least the full box width, height at least 0.01) and the renderer; interaction dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultBaseMaskParams, defineBoxMask, type BoxGeometry, type BoxMaskParams } from '../box-like';
import { MIN_MASK_DIMENSION, type MaskBox } from '../geometry';
import { traceBand } from './rectangle';

function defaultParams(elementSize?: MaskBox): BoxMaskParams {
  const w = Math.abs(elementSize?.width ?? 0);
  const h = Math.abs(elementSize?.height ?? 0);
  const diagonal = w > 0 && h > 0 ? Math.sqrt(w ** 2 + h ** 2) : 0;
  const fullSpanWidth = w > 0 ? diagonal / w : Math.SQRT2;
  return { ...defaultBaseMaskParams(), centerX: 0, centerY: 0, width: Math.max(fullSpanWidth, 1), height: 0.6, rotation: 0, scale: 1 };
}

function geometry(params: BoxMaskParams, box: MaskBox): BoxGeometry {
  return {
    centerX: box.width / 2 + params.centerX * box.width,
    centerY: box.height / 2 + params.centerY * box.height,
    halfWidth: Math.max(params.width * box.width, box.width) / 2,
    halfHeight: (Math.max(params.height, MIN_MASK_DIMENSION) * box.height) / 2,
    rotationRad: (params.rotation * Math.PI) / 180,
  };
}

export const cinematicBarsMask = defineBoxMask({ type: 'cinematic-bars', name: 'Cinematic bars', trace: traceBand, defaultParams, geometry });
