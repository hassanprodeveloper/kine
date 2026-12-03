// `media.reveal {assetId}` (03 §3): show the asset's original file in the OS file manager. The engine resolves the file
// (ready asset, inside the project root, realpath) and main performs `shell.showItemInFolder` (host RPC, Q-1-29);
// the renderer never sees a path.
import { MediaRevealPayloadSchema, MediaRevealResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'media.reveal',
  payload: MediaRevealPayloadSchema,
  result: MediaRevealResultSchema,
  stream: 'project',
  async handle(ctx, { assetId }) {
    if (ctx.projectId === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    // `permission_denied` (outside the root) propagates; null = unknown / not ready / not available.
    const file = ctx.engine.get('mediaResolver').resolve(ctx.projectId, assetId, 'original');
    if (file === null) throw kineError('invalid_request', `unknown or unavailable asset ${assetId}`, { at: ctx.now });
    await ctx.engine.get('hostRpc').call('shell.showItemInFolder', { absPath: file.absPath });
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
