import { LlmUsageLimitsPayloadSchema, LlmUsageLimitsResultSchema } from '@kine/schema';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'llm.usageLimits',
  payload: LlmUsageLimitsPayloadSchema,
  result: LlmUsageLimitsResultSchema,
  stream: 'app',
  handle: (ctx) => ctx.engine.get('llmStatus').usageLimits(),
});
