// card.quote (V2-T06): what card.generate would cost; read-only, never calls a provider.
import { CardQuotePayloadSchema, QuoteSchema } from '@kine/schema';
import { resolveVideoModelFor } from '../domain/video-model';
import { kineError } from '../errors';
import { quoteFor } from '../quotes/quote';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'card.quote',
  payload: CardQuotePayloadSchema,
  result: QuoteSchema,
  stream: 'project',
  handle(ctx, { cardId, variants }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const row = sqlite.prepare('SELECT s.model_id, s.id FROM card c JOIN shot s ON s.id = c.shot_id WHERE c.id = ? AND c.deleted_at IS NULL').get(cardId) as { model_id: string | null; id: string } | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown video card ${cardId}`, { at: ctx.now });
    const manifest = resolveVideoModelFor(ctx.engine, sqlite, row.model_id);
    return quoteFor([{ label: manifest.displayName, manifest, takes: variants ?? 1 }]);
  },
});
