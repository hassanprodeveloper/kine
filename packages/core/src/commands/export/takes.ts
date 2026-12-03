// export.takes (03 §3, 10 §7): export the selected takes of a scope as clips. Returns at once; the job runs in the background.
import { ExportStartResultSchema, ExportTakesPayloadSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { createExportJob } from './shared';

export const command = defineCommand({
  type: 'export.takes',
  payload: ExportTakesPayloadSchema,
  result: ExportStartResultSchema,
  stream: 'project',
  handle: (ctx, { scope, format, destination }) => createExportJob(ctx, 'clips', { scope, format }, destination),
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
