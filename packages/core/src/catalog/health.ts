// Model health (V14-T11, PLAN 9.09, U21): a card's model against the manifest catalogue.
import type { ModelManifest } from '@kine/schema';

export type ModelHealth = 'ok' | 'deprecated' | 'removed';
export interface ModelHealthResult {
  health: ModelHealth;
  replacementModelId?: string;
}

type Entry = Pick<ModelManifest, 'id' | 'provider' | 'modality' | 'status'>;

/** The leading word of a model id ("seedance-2.0-fast" -> "seedance"): ties a removed id to its provider. */
const leadWord = (id: string): string => id.split(/[-.]/)[0] ?? id;

/**
 * Q-V14-8: the replacement is the same provider's newest `ga` model of the same kind, newest = last in manifest order.
 * A removed id has no manifest, so its provider and kind come from the video model sharing its leading word (A-V14-T11-1).
 */
export function modelHealth(models: readonly Entry[], modelId: string | null, kind: 'image' | 'video' = 'video'): ModelHealthResult {
  if (modelId === null || modelId === '') return { health: 'ok' };
  const own = models.find((m) => m.id === modelId);
  if (own !== undefined && own.status !== 'deprecated') return { health: 'ok' };
  const ref = own ?? models.find((m) => m.modality === kind && leadWord(m.id) === leadWord(modelId));
  const health = own === undefined ? 'removed' : 'deprecated';
  if (ref === undefined) return { health };
  const next = models.filter((m) => m.provider === ref.provider && m.modality === ref.modality && m.status === 'ga' && m.id !== modelId).at(-1);
  return next === undefined ? { health } : { health, replacementModelId: next.id };
}
