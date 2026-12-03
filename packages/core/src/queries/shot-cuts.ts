// shot.cuts (03 §4, DL-V7-T11): the cuts of one shot ordered by `ord`; a shot without cut rows gets the one cut its spec implies.
import { ShotCutsPayloadSchema, ShotCutsResultSchema } from '@kine/schema';
import { readCuts } from '../domain/shot-cuts';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'shot.cuts',
  payload: ShotCutsPayloadSchema,
  result: ShotCutsResultSchema,
  stream: 'project',
  handle(ctx, { shotId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const cuts = readCuts(open.db.sqlite, shotId);
    if (cuts === null) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
    return { cuts };
  },
});
