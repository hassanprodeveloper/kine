// sequence.merge (03 §3 `sequence`): its scenes join the previous sequence and the row is deleted; the first sequence cannot merge.
import { SequenceMergePayloadSchema, SequenceMergeResultSchema } from '@kine/schema';
import { syncSequences } from '../../domain/sequences';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'sequence.merge',
  payload: SequenceMergePayloadSchema,
  result: SequenceMergeResultSchema,
  stream: 'project',
  handle(ctx, { sequenceId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const all = tx.sqlite.prepare('SELECT id FROM sequence ORDER BY ord, id').all() as { id: string }[];
      const at = all.findIndex((s) => s.id === sequenceId);
      if (at < 0) throw kineError('invalid_request', `unknown sequence ${sequenceId}`, { at: ctx.now });
      if (at === 0) throw kineError('invalid_request', 'first_sequence: the first sequence has no previous one to join', { at: ctx.now });
      const into = all[at - 1]!.id;
      const moved = tx.sqlite.prepare('SELECT id FROM scene WHERE sequence_id = ? ORDER BY order_key, id').all(sequenceId) as { id: string }[];
      tx.sqlite.prepare('UPDATE scene SET sequence_id = ? WHERE sequence_id = ?').run(into, sequenceId);
      tx.sqlite.prepare('DELETE FROM sequence WHERE id = ?').run(sequenceId);
      const synced = syncSequences(tx.sqlite);
      open.events.emit(
        [
          ...moved.map((m) => ({ type: 'scene.upserted' as const, entityId: m.id, data: { sequence_id: into } })),
          { type: 'sequence.removed', entityId: sequenceId, data: {} },
          ...synced,
        ],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      return { intoSequenceId: into };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
