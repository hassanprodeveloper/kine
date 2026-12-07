// sheet.quote (V2-T06): what sheet.generate would cost (one take per call, DL-16).
import { QuoteSchema, SheetQuotePayloadSchema } from '@kine/schema';
import { wantsDraftFor } from '../domain/draft';
import { resolveSheetModel } from '../domain/sheet-prompt';
import { kineError } from '../errors';
import { quoteFor } from '../quotes/quote';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'sheet.quote',
  payload: SheetQuotePayloadSchema,
  result: QuoteSchema,
  stream: 'project',
  handle(ctx, { modelId, draft }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const manifest = resolveSheetModel(ctx, open.db.sqlite, modelId);
    // V4-T10: a draft is quoted with the final it may be finalized into (needs a `size` param to draw a smaller draft).
    if ((manifest.params ?? []).some((p) => p.key === 'size') && wantsDraftFor(open.db.sqlite, draft)) {
      return quoteFor([
        { label: 'Draft', manifest, takes: 1 },
        { label: 'Final', manifest, takes: 1 },
      ]);
    }
    return quoteFor([{ label: manifest.displayName, manifest, takes: 1 }]);
  },
});
