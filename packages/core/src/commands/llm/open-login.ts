// `llm.openLogin` (03 §3, 08 §2): opens the CLI's own sign-in in a terminal; the user then presses Recheck.
import { LlmOpenLoginPayloadSchema, LlmOpenLoginResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { assertBackend } from './backend';

export const command = defineCommand({
  type: 'llm.openLogin',
  payload: LlmOpenLoginPayloadSchema,
  result: LlmOpenLoginResultSchema,
  stream: 'app',
  handle: async (ctx, p) => {
    assertBackend(ctx, p.backend);
    await ctx.engine.get('llmStatus').openLogin();
    return { opened: true };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
