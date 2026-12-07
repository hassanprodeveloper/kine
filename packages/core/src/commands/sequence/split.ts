// sequence.split (03 §3 `sequence`, DL-121): a new sequence starts at `sceneId` and takes it and the rest of its run.
import { SequenceSplitPayloadSchema, SequenceSplitResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { syncSequences } from '../../domain/sequences';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'sequence.split',
  payload: SequenceSplitPayloadSchema,
  result: SequenceSplitResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, title, actLabel, summary }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const scene = tx.sqlite.prepare('SELECT order_key AS k, sequence_id AS q FROM scene WHERE id = ?').get(sceneId) as { k: string; q: string } | undefined;
      if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      const first = tx.sqlite.prepare('SELECT id FROM scene WHERE sequence_id = ? ORDER BY order_key, id LIMIT 1').get(scene.q) as { id: string };
      if (first.id === sceneId) throw kineError('invalid_request', `first_scene: the scene already starts its sequence`, { at: ctx.now });
      const from = tx.sqlite.prepare('SELECT project_id AS p FROM sequence WHERE id = ?').get(scene.q) as { p: string };
      const sequenceId = ulid(ctx.now);
      const count = (tx.sqlite.prepare('SELECT COUNT(*) AS n FROM sequence').get() as { n: number }).n;
      tx.sqlite
        .prepare("INSERT INTO sequence (id, project_id, ord, title, act_label, summary, status) VALUES (?,?,?,?,?,?,'draft')")
        .run(sequenceId, from.p, count, title, actLabel ?? null, summary ?? '');
      const moved = tx.sqlite.prepare('SELECT id FROM scene WHERE sequence_id = ? AND order_key >= ? ORDER BY order_key, id').all(scene.q, scene.k) as { id: string }[];
      tx.sqlite.prepare('UPDATE scene SET sequence_id = ? WHERE sequence_id = ? AND order_key >= ?').run(sequenceId, scene.q, scene.k);
      const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      const synced = syncSequences(tx.sqlite);
      const fresh = tx.sqlite.prepare('SELECT ord, status FROM sequence WHERE id = ?').get(sequenceId) as { ord: number; status: 'draft' | 'approved' };
      open.events.emit(
        [
          { type: 'sequence.upserted', entityId: sequenceId, data: { ord: fresh.ord, title, act_label: actLabel ?? null, summary: summary ?? '', status: fresh.status } },
          ...moved.map((m) => ({ type: 'scene.upserted' as const, entityId: m.id, data: { sequence_id: sequenceId } })),
          ...synced.filter((e) => e.entityId !== sequenceId),
        ],
        opts,
      );
      return { sequenceId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
