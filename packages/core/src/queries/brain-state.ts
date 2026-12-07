// brain.state (DL-134): the film's brain plus its session numbers. FB1 has no session yet, so those are the empty
// values; FB2 computes them (A-FB1-T01b-3).
import type * as z from 'zod';
import { BrainStatePayloadSchema, BrainStateResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { readBrain } from '../llm/brain/film-brain';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'brain.state',
  payload: BrainStatePayloadSchema,
  result: BrainStateResultSchema,
  stream: 'project',
  handle(ctx): z.output<typeof BrainStateResultSchema> {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return {
      brain: readBrain(open.db.sqlite),
      session: { state: 'none', estTokens: 0, turns: 0, lastTurnAt: null },
      totals: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      lastHitRatio: null,
    };
  },
});
