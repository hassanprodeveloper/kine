import type { ModelManifest } from '@kine/schema';
import type { PackLimits } from './pack';

/** Most cuts one generation may hold (DL-105). */
export const PACK_MAX_CUTS = 4;

/** Packing limits of a model, from `capabilities.durations`; null durations means no duration cap. */
export function packLimitsOf(manifest: Pick<ModelManifest, 'capabilities'>): PackLimits {
  const d = manifest.capabilities.durations;
  return {
    maxDurationSec: d ? d.max : null,
    minDurationSec: d ? d.min : null,
    allowed: d?.allowed ?? null,
    maxCuts: PACK_MAX_CUTS,
  };
}
