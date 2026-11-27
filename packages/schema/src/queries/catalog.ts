// catalog.* queries (Q-1-50). `catalog.models` returns every shipped manifest (05 §4, 06).
import * as z from 'zod';
import { ModelManifestSchema } from '../manifest';
import { defineQuerySchemas } from './map';

export const CatalogModelsResultSchema = z.object({ models: z.array(ModelManifestSchema) });
export type CatalogModelsResult = z.infer<typeof CatalogModelsResultSchema>;

declare module './map' {
  interface QueryMap {
    'catalog.models': { payload: Record<string, never>; result: CatalogModelsResult };
  }
}

defineQuerySchemas({
  'catalog.models': { payload: z.object({}), result: CatalogModelsResultSchema },
});
