// `app.revealDataFolder` (DL-95 (6)): the engine asks the host to show `paths.userData` in the OS file manager
// (host RPC `shell.revealPath`). A host failure surfaces as the host's own error (`io`/`internal`, 09).
import { AppRevealDataFolderPayloadSchema, AppRevealDataFolderResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'app.revealDataFolder',
  payload: AppRevealDataFolderPayloadSchema,
  result: AppRevealDataFolderResultSchema,
  stream: 'app',
  async handle(ctx) {
    await ctx.engine.get('hostRpc').call('shell.revealPath', { path: ctx.engine.paths.userData });
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
