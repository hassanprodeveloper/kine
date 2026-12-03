// export.retryDelivery (03 §3, DL-101 (3)): a job that failed at delivery keeps its temp output; this delivers it again,
// to `destination` when given (stored on the job), else the job's own folder.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ExportRetryDeliveryPayloadSchema, ExportRetryDeliveryResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'export.retryDelivery',
  payload: ExportRetryDeliveryPayloadSchema,
  result: ExportRetryDeliveryResultSchema,
  stream: 'project',
  handle(ctx, { exportId, destination }) {
    const open = openUnlockedProject(ctx);
    const row = open.tx((tx) => tx.sqlite.prepare('SELECT state, tmp_rel_path FROM export_job WHERE id = ?').get(exportId) as { state: string; tmp_rel_path: string } | undefined);
    if (!row) throw kineError('invalid_request', `unknown export ${exportId}`, { at: ctx.now });
    if (row.state !== 'failed' || !existsSync(join(open.root, row.tmp_rel_path))) throw kineError('invalid_request', 'This export has no kept output to deliver', { at: ctx.now });
    if (destination !== undefined) open.tx((tx) => void tx.sqlite.prepare('UPDATE export_job SET out_dir = ?, updated_at = ? WHERE id = ?').run(destination, ctx.now, exportId));
    ctx.engine.get('mediaExport').retryDelivery(open.id, exportId);
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
