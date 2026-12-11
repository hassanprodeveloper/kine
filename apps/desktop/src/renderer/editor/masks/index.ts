// The nine mask types (A-E7-3, A-E7-8). Ported in shape from opencut-classic (pinned cf5e79e9) apps/web/src/masks/index.ts (registry lookup, buildDefaultMaskInstance) and builtin/definitions/index.ts (registerDefaultMasks); no icons, no React.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorMask } from '@kine/schema';
import type { MaskBox } from './geometry';
import { cinematicBarsMask } from './definitions/cinematic-bars';
import { diamondMask } from './definitions/diamond';
import { ellipseMask } from './definitions/ellipse';
import { heartMask } from './definitions/heart';
import { rectangleMask } from './definitions/rectangle';
import { splitMask } from './definitions/split';
import { starMask } from './definitions/star';
import { textMask } from './definitions/text';
import { freeformMask } from './freeform/definition';
import { MasksRegistry, type MaskType } from './registry';

export { MasksRegistry, type MaskDefinition, type MaskDrawEnv, type MaskType, type MaskParamsByType } from './registry';
export { featherBlurPx, featherFilter, MAX_FEATHER } from './feather';
export { placeInBox, type MaskBox, type MaskCtx } from './geometry';

/** Menu order (E7-T03b): the upstream registration order. */
export const MASK_TYPES: MaskType[] = ['split', 'cinematic-bars', 'rectangle', 'ellipse', 'heart', 'diamond', 'star', 'text', 'freeform'];

export const masksRegistry = new MasksRegistry();
for (const d of [splitMask, cinematicBarsMask, rectangleMask, ellipseMask, heartMask, diamondMask, starMask, textMask, freeformMask]) masksRegistry.register(d);

export const getMaskDefinition = <T extends MaskType>(type: T) => masksRegistry.get(type);

/** A new mask of `type` with the upstream default params (buildDefaultMaskInstance). */
export function buildDefaultMask(type: MaskType, id: string, elementSize?: MaskBox): EditorMask {
  return { id, type, params: masksRegistry.get(type).defaultParams(elementSize) } as EditorMask;
}
