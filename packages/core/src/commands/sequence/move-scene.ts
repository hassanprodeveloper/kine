// sequence.moveScene (03 §3 `sequence`): the scene gets an `order_key` after the last scene of the target (before the next
// sequence's first scene) so both runs stay contiguous. An emptied sequence is deleted unless it is the only one.
import { SequenceMoveScenePayloadSchema, SequenceMoveSceneResultSchema } from '@kine/schema';
import { orderKeyBetween } from '../../domain/order-key';
import { syncSequences } from '../../domain/sequences';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'sequence.moveScene',
  payload: SequenceMoveScenePayloadSchema,
  result: SequenceMoveSceneResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, sequenceId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const all = tx.sqlite.prepare('SELECT id, order_key AS k, sequence_id AS q FROM scene ORDER BY order_key, id').all() as { id: string; k: string; q: string }[];
      const me = all.find((s) => s.id === sceneId);
      if (me === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      const target = tx.sqlite.prepare('SELECT id FROM sequence WHERE id = ?').get(sequenceId);
      if (target === undefined) throw kineError('invalid_request', `unknown sequence ${sequenceId}`, { at: ctx.now });
      if (me.q === sequenceId) return { sceneId };
      const others = all.filter((s) => s.id !== sceneId);
      let last = -1;
      others.forEach((s, i) => {
        if (s.q === sequenceId) last = i;
      });
      if (last < 0) throw kineError('invalid_request', `sequence ${sequenceId} has no scenes to place the scene after`, { at: ctx.now });
      const orderKey = orderKeyBetween(others[last]!.k, others[last + 1]?.k ?? null);
      tx.sqlite.prepare('UPDATE scene SET order_key = ?, sequence_id = ? WHERE id = ?').run(orderKey, sequenceId, sceneId);
      const removed: string[] = [];
      const left = (tx.sqlite.prepare('SELECT COUNT(*) AS n FROM scene WHERE sequence_id = ?').get(me.q) as { n: number }).n;
      const total = (tx.sqlite.prepare('SELECT COUNT(*) AS n FROM sequence').get() as { n: number }).n;
      if (left === 0 && total > 1) {
        tx.sqlite.prepare('DELETE FROM sequence WHERE id = ?').run(me.q);
        removed.push(me.q);
      }
      const synced = syncSequences(tx.sqlite);
      open.events.emit(
        [
          { type: 'scene.reordered', entityId: sceneId, data: { order_key: orderKey } },
          { type: 'scene.upserted', entityId: sceneId, data: { sequence_id: sequenceId } },
          ...removed.map((id) => ({ type: 'sequence.removed' as const, entityId: id, data: {} })),
          ...synced,
        ],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      return { sceneId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
