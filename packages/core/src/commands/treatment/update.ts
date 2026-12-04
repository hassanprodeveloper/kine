// treatment.update (V5-T02, DL-121): manual full replace; writes the file with source `user` and moves `project:treatment` to `draft`.
import { TreatmentUpdatePayloadSchema, TreatmentUpdateResultSchema } from '@kine/schema';
import { moveStage } from '../../stages/repo';
import { writeTreatment } from '../../treatment/store';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'treatment.update',
  payload: TreatmentUpdatePayloadSchema,
  result: TreatmentUpdateResultSchema,
  stream: 'project',
  handle(ctx, { treatment }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      const file = writeTreatment(open, treatment, 'user', ctx.now);
      const env = { projectId: row.id, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitCtx) };
      moveStage(tx.orm, env, { subjectType: 'project', subjectId: row.id, stage: 'treatment', status: 'draft', eventReason: 'user' });
      return { updatedAt: file.updatedAt };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
