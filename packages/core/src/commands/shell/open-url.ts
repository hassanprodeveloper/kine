// `shell.openUrl` (03 §3, Q-1-91): open a link in the user's browser via host RPC `shell.openExternal`;
// main's `https:` host allow-list (Q-1-4) decides, a refusal comes back as the RPC error.
import { ShellOpenUrlPayloadSchema, ShellOpenUrlResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'shell.openUrl',
  payload: ShellOpenUrlPayloadSchema,
  result: ShellOpenUrlResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    await ctx.engine.get('hostRpc').call('shell.openExternal', { url: p.url });
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
