// history.state (A-V17-5, 03 §4): the undo/redo flags of the open project, read without applying anything.
import { HistoryStatePayloadSchema, HistoryStateResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { historyFlags } from '../history/stack';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'history.state',
  payload: HistoryStatePayloadSchema,
  result: HistoryStateResultSchema,
  stream: 'project',
  handle(ctx, { projectId }) {
    const open = ctx.engine.get('projects').current(projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return historyFlags(open);
  },
});
