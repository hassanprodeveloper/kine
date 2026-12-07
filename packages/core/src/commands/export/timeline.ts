// export.timeline (03 §3, 10 §7): EDL or FCPXML of the selected takes of a scope, with the clips it names.
import { ExportStartResultSchema, ExportTimelinePayloadSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { createExportJob } from './shared';

export const command = defineCommand({
  type: 'export.timeline',
  payload: ExportTimelinePayloadSchema,
  result: ExportStartResultSchema,
  stream: 'project',
  handle: (ctx, { scope, format, destination }) => createExportJob(ctx, format, { scope, format }, destination),
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
