// studio.library (spec 16 §8): the Studio library's project id; the Home renderer routes `studio.*` to `project:<id>`.
import { StudioLibraryPayloadSchema, StudioLibraryResultSchema } from '@kine/schema';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'studio.library',
  payload: StudioLibraryPayloadSchema,
  result: StudioLibraryResultSchema,
  stream: 'app',
  handle: (ctx) => ({ projectId: ctx.engine.get('studioLibraryId') }),
});
