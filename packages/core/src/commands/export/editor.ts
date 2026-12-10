// export.editor (03 §3, A-E4-2): export the edited timeline as one file. Returns at once; the job runs in the background.
import { ExportEditorPayloadSchema, ExportEditorResultSchema } from '@kine/schema';
import { planEditorExport } from '../../editor/export-plan';
import { projectFps, readEditorProject } from '../../editor/store';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { createExportJob } from './shared';

export const command = defineCommand({
  type: 'export.editor',
  payload: ExportEditorPayloadSchema,
  result: ExportEditorResultSchema,
  stream: 'project',
  handle: (ctx, { format, destination }) => {
    const open = openUnlockedProject(ctx);
    const plan = open.tx((tx) => planEditorExport(readEditorProject(tx.sqlite).project, projectFps(tx.sqlite)));
    if (plan.durationTicks === 0 && plan.segments.length === 0 && plan.reasons.length === 0) {
      throw kineError('invalid_request', 'empty_timeline: nothing on the timeline to export', { at: ctx.now });
    }
    const { exportId } = createExportJob(ctx, 'editor', { format, path: plan.path, sidecars: false }, destination);
    return { exportId, path: plan.path };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
