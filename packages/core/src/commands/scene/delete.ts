// scene.delete (03 §3, 04 §7): an approved scene, or one whose shots node exists, is `locked` (its work hangs off that node).
import { SceneDeletePayloadSchema, SceneDeleteResultSchema } from '@kine/schema';
import { syncSequences } from '../../domain/sequences';
import { kineError } from '../../errors';
import { deleteStage, recomputeScenesStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.delete',
  payload: SceneDeletePayloadSchema,
  result: SceneDeleteResultSchema,
  stream: 'project',
  handle(ctx, { id }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT shots_node_id AS s, approved_at AS a FROM scene WHERE id = ?').get(id) as { s: string | null; a: number | null } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown scene ${id}`, { at: ctx.now });
      if (row.a !== null) throw kineError('locked', 'the scene is approved and cannot be deleted', { at: ctx.now });
      if (row.s !== null) throw kineError('locked', 'the scene has a shots node and cannot be deleted', { at: ctx.now });
      tx.sqlite.prepare('DELETE FROM scene WHERE id = ?').run(id);
      if (ctx.projectId !== undefined) {
        deleteStage(tx.orm, ctx.projectId, 'scene', id, 'scene');
        deleteStage(tx.orm, ctx.projectId, 'scene', id, 'bible');
        deleteStage(tx.orm, ctx.projectId, 'scene', id, 'plan');
        recomputeScenesStage(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) }, 'user');
      }
      open.events.emit([{ type: 'scene.removed', entityId: id, data: {} }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      const seqEvents = syncSequences(tx.sqlite);
      if (seqEvents.length > 0) open.events.emit(seqEvents, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id });
      return { id };
    });
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
