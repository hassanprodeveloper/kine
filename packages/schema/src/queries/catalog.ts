// catalog.* queries (Q-1-50). `catalog.models` returns every shipped manifest (05 §4, 06).
import * as z from 'zod';
import { ModelManifestSchema } from '../manifest';
import { defineQuerySchemas } from './map';

/** Per model: usable now = its provider has saved keys and all tested `valid` (13 §2 step 4, Q-1-95). */
export const ModelAvailabilitySchema = z.strictObject({
  modelId: z.string(),
  provider: z.string(),
  available: z.boolean(),
});
export const CatalogModelsResultSchema = z.object({
  models: z.array(ModelManifestSchema),
  availability: z.array(ModelAvailabilitySchema),
});
export type CatalogModelsResult = z.infer<typeof CatalogModelsResultSchema>;

declare module './map' {
  interface QueryMap {
    'catalog.models': { payload: Record<string, never>; result: CatalogModelsResult };
  }
}

defineQuerySchemas({
  'catalog.models': { payload: z.object({}), result: CatalogModelsResultSchema },
});
