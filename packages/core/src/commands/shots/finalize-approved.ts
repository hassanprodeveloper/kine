// shots.finalizeApproved (W25, A-8): a final take for every approved card of the Shots node whose selected take is a
// ready draft, in script order, in one transaction. Cards with a final take already in flight are skipped.
import { ShotsFinalizeApprovedPayloadSchema, ShotsFinalizeApprovedResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { finalizeTake } from '../../domain/finalize';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'shots.finalizeApproved',
  payload: ShotsFinalizeApprovedPayloadSchema,
  result: ShotsFinalizeApprovedResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const project = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const catalog = ctx.engine.get('catalog');
    return project.tx((tx) => {
      if (tx.sqlite.prepare("SELECT id FROM node WHERE id = ? AND type = 'shots'").get(payload.shotsNodeId) === undefined) {
        throw kineError('invalid_request', `unknown Shots node ${payload.shotsNodeId}`, { at: ctx.now });
      }
      const drafts = tx.sqlite
        .prepare(
          `SELECT c.id AS card_id, t.id AS take_id FROM card c JOIN shot s ON s.id = c.shot_id JOIN scene sc ON sc.id = s.scene_id JOIN take t ON t.id = c.selected_take_id
           WHERE c.node_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL AND s.status = 'approved' AND t.kind = 'draft' AND t.status = 'ready'
           ORDER BY sc.order_key, s.order_key`,
        )
        .all(payload.shotsNodeId) as { card_id: string; take_id: string }[];
      const submitted: { cardId: string; takeId: string }[] = [];
      for (const d of drafts) {
        const r = finalizeTake(tx, project, emitCtx, ctx.now, catalog, { takeId: d.take_id });
        if (r.outcome === 'submitted') submitted.push({ cardId: d.card_id, takeId: r.takeId });
      }
      return { submitted };
    });
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
