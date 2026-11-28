// `llm.setPath` (03 §3, Q-1-42). Logic lives in LlmStatusService (core/llm/status.ts).
import { LlmSetPathPayloadSchema, BackendStatusSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'llm.setPath',
  payload: LlmSetPathPayloadSchema,
  result: BackendStatusSchema,
  stream: 'app',
  handle: (ctx, p) => ctx.engine.get('llmStatus').setPath(p.path),
});
