// sheet.quote (V2-T06): what sheet.generate would cost (one take per call, DL-16).
import { QuoteSchema, SheetQuotePayloadSchema } from '@kine/schema';
import { resolveSheetModel } from '../domain/sheet-prompt';
import { kineError } from '../errors';
import { quoteFor } from '../quotes/quote';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'sheet.quote',
  payload: SheetQuotePayloadSchema,
  result: QuoteSchema,
  stream: 'project',
  handle(ctx, { modelId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const manifest = resolveSheetModel(ctx, open.db.sqlite, modelId);
    return quoteFor([{ label: manifest.displayName, manifest, takes: 1 }]);
  },
});
