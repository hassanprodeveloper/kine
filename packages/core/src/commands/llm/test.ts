// `llm.test` (03 §3, Q-1-42). Logic lives in LlmStatusService (core/llm/status.ts).
import { LlmTestPayloadSchema, BackendStatusSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'llm.test',
  payload: LlmTestPayloadSchema,
  result: BackendStatusSchema,
  stream: 'app',
  handle: (ctx) => ctx.engine.get('llmStatus').test(),
});
