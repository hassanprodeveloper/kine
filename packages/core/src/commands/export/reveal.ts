// `export.reveal {exportId}` (A-V16-T03-1, nearest pattern `media.reveal`): show a done job's delivered folder
// (`export_job.out_rel_path`, absolute after delivery, A-V16-T09-1) in the OS file manager through host RPC `shell.revealPath`.
import { isAbsolute } from 'node:path';
import { ExportRevealPayloadSchema, ExportRevealResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'export.reveal',
  payload: ExportRevealPayloadSchema,
  result: ExportRevealResultSchema,
  stream: 'project',
  async handle(ctx, { exportId }) {
    const open = openUnlockedProject(ctx);
    const row = open.tx((tx) => tx.sqlite.prepare('SELECT state, out_rel_path FROM export_job WHERE id = ?').get(exportId) as { state: string; out_rel_path: string | null } | undefined);
    if (!row) throw kineError('invalid_request', `unknown export ${exportId}`, { at: ctx.now });
    if (row.state !== 'done' || row.out_rel_path === null || !isAbsolute(row.out_rel_path)) throw kineError('invalid_request', 'This export has no delivered folder', { at: ctx.now });
    await ctx.engine.get('hostRpc').call('shell.revealPath', { path: row.out_rel_path });
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
