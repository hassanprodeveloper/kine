// credits.ledger (V12-T06): stored entries, derived rows and flags. Read-only.
import { CreditsLedgerPayloadSchema, CreditsLedgerResultSchema } from '@kine/schema';
import { readCreditsLedger } from '../credits/ledger';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'credits.ledger',
  payload: CreditsLedgerPayloadSchema,
  result: CreditsLedgerResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return readCreditsLedger(open.db.sqlite);
  },
});
