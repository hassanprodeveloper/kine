// `app.pickDirectory` (Q-1-29, Q-1-31): the renderer cannot reach main, so the engine asks the host to open the
// native folder dialog (host RPC `dialog.openDirectory`) and returns the chosen absolute path, or null on cancel.
import { AppPickDirectoryPayloadSchema, AppPickDirectoryResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'app.pickDirectory',
  payload: AppPickDirectoryPayloadSchema,
  result: AppPickDirectoryResultSchema,
  stream: 'app',
  async handle(ctx) {
    return ctx.engine.get('hostRpc').call('dialog.openDirectory', {});
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
