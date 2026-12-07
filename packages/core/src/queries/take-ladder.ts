// take.ladder (03 §4, V9-T05): cheapest-first fixes for a take. Read-only; every rung is a command the user confirms.
import { LadderSchema, TakeLadderPayloadSchema } from '@kine/schema';
import { kineError } from '../errors';
import { ladderFor, ladderInput } from '../review/ladder';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'take.ladder',
  payload: TakeLadderPayloadSchema,
  result: LadderSchema,
  stream: 'project',
  handle(ctx, { takeId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const input = ladderInput(open.db.sqlite, takeId);
    if (input === null) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    return ladderFor(input);
  },
});
