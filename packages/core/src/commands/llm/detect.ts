// `llm.detect` (03 §3, Q-1-42). Logic lives in LlmStatusService (core/llm/status.ts).
import { LlmDetectPayloadSchema, BackendStatusSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'llm.detect',
  payload: LlmDetectPayloadSchema,
  result: BackendStatusSchema,
  stream: 'app',
  handle: (ctx) => ctx.engine.get('llmStatus').refresh(),
});
