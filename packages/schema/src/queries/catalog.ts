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
/** One composer option chip of a model (16 §3.2): the manifest param, resolved with its default. */
export const OptionSpecSchema = z.strictObject({
  key: z.string(),
  type: z.enum(['enum', 'int', 'number', 'bool', 'string']),
  label: z.string(),
  default: z.unknown(),
  options: z.array(z.strictObject({ value: z.union([z.string(), z.number()]), label: z.string() })).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
});
export type OptionSpec = z.infer<typeof OptionSpecSchema>;

export const CatalogModelsResultSchema = z.object({
  models: z.array(ModelManifestSchema),
  availability: z.array(ModelAvailabilitySchema),
  /** Option specs per model id (modelId → chips), from `params` (16 §3.2). */
  optionSpecs: z.record(z.string(), z.array(OptionSpecSchema)),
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
