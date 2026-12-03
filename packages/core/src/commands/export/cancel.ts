// export.cancel (03 §3): kills the running ffmpeg; the job ends `cancelled` and its temp folder is removed.
import { ExportCancelPayloadSchema, ExportCancelResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'export.cancel',
  payload: ExportCancelPayloadSchema,
  result: ExportCancelResultSchema,
  stream: 'project',
  handle(ctx, { exportId }) {
    const open = openUnlockedProject(ctx);
    const row = open.tx((tx) => tx.sqlite.prepare('SELECT state FROM export_job WHERE id = ?').get(exportId) as { state: string } | undefined);
    if (!row) throw kineError('invalid_request', `unknown export ${exportId}`, { at: ctx.now });
    // A job that already ended is left as it is.
    if (row.state === 'queued' || row.state === 'running') ctx.engine.get('mediaExport').cancelExport(open.id, exportId);
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
