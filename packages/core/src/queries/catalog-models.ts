import { CatalogModelsResultSchema } from '@kine/schema';
import * as z from 'zod';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'catalog.models',
  payload: z.object({}),
  result: CatalogModelsResultSchema,
  stream: 'app',
  handle: (ctx) => ({ models: ctx.engine.get('catalog').models() }),
});
