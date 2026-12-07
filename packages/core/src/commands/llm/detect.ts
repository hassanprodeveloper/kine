// `llm.detect` (03 §3, Q-1-42). Logic lives in LlmStatusService (core/llm/status.ts).
import { LlmDetectPayloadSchema, BackendStatusSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { assertBackend } from './backend';

export const command = defineCommand({
  type: 'llm.detect',
  payload: LlmDetectPayloadSchema,
  result: BackendStatusSchema,
  stream: 'app',
  handle(ctx, p) {
    assertBackend(ctx, p.backend);
    return ctx.engine.get('llmStatus').refresh();
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
