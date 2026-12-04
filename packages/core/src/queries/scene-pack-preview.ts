// scene.packPreview (V8-T09, DL-119): read-only packing of a scene's shots and its two quotes.
import { ScenePackPreviewPayloadSchema, ScenePackPreviewResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { packPreview } from '../pack/preview';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'scene.packPreview',
  payload: ScenePackPreviewPayloadSchema,
  result: ScenePackPreviewResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return packPreview(ctx.engine, open.db.sqlite, sceneId);
  },
});
