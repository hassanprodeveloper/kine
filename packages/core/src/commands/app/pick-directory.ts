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
    // Test builds only (Q-1-26, 14 §7): e2e cannot drive the native dialog, so the env var stands in for the pick.
    const testRoot = ctx.engine.boot.testMode ? process.env['KINE_TEST_PROJECTS_ROOT'] : undefined;
    if (testRoot) return { path: testRoot };
    return ctx.engine.get('hostRpc').call('dialog.openDirectory', {});
  },
});
