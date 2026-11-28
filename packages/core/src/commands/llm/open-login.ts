// `llm.openLogin` (03 §3, 08 §2): opens the CLI's own sign-in in a terminal; the user then presses Recheck.
import { LlmOpenLoginPayloadSchema, LlmOpenLoginResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'llm.openLogin',
  payload: LlmOpenLoginPayloadSchema,
  result: LlmOpenLoginResultSchema,
  stream: 'app',
  handle: async (ctx) => {
    await ctx.engine.get('llmStatus').openLogin();
    return { opened: true };
  },
});
