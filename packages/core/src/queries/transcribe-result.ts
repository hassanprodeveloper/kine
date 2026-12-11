// transcribe.result (E8-T01c): segments of a session run, in source time. Read-only; the segments never travel in an event.
import { TranscribeResultPayloadSchema, TranscribeResultResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'transcribe.result',
  payload: TranscribeResultPayloadSchema,
  result: TranscribeResultResultSchema,
  stream: 'project',
  handle(ctx, { runId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return ctx.engine.get('transcribeRuns').forProject(open).result(runId);
  },
});
