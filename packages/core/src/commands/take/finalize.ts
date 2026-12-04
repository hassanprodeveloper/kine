// take.finalize (03 §3, W25, A-8): the final take of an approved shot's ready draft. Node-first: the final take and its
// waiting attempt are written here; the tracker submits it. On ready it becomes the selected take (domain/finalize.ts).
import { TakeFinalizePayloadSchema, TakeFinalizeResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { finalizeTake } from '../../domain/finalize';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'take.finalize',
  payload: TakeFinalizePayloadSchema,
  result: TakeFinalizeResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const project = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return project.tx((tx) => finalizeTake(tx, project, emitCtx, ctx.now, ctx.engine.get('catalog'), payload, ctx));
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
