// scene.fixRoundQuote (V9-T06): the scene's prompt-level fixes as one batch with one quote. Read-only; it spends nothing.
import { SceneFixRoundQuotePayloadSchema, SceneFixRoundQuoteResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { batchQuote, fixRoundBatch } from '../review/fix-round';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'scene.fixRoundQuote',
  payload: SceneFixRoundQuotePayloadSchema,
  result: SceneFixRoundQuoteResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    if (sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
    const batch = fixRoundBatch(sqlite, sceneId);
    return { ...batch, quote: batchQuote(sqlite, batch.items) };
  },
});
