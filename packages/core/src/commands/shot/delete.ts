// shot.delete (03 §3, B-M1; 04 §9): an approved shot, or one with any take, is `locked`. Otherwise one transaction removes its cuts,
// looks, card, stage records and the shot; the next shot loses a `chain_prev` that pointed at it.
import { ShotDeletePayloadSchema, ShotDeleteResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { deleteStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'shot.delete',
  payload: ShotDeletePayloadSchema,
  result: ShotDeleteResultSchema,
  stream: 'project',
  handle(ctx, { id }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT scene_id AS s, order_key AS k, status, approved_at AS a FROM shot WHERE id = ?').get(id) as { s: string; k: string; status: string; a: number | null } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown shot ${id}`, { at: ctx.now });
      if (row.a !== null || row.status === 'approved') throw kineError('locked', 'the shot is approved and cannot be deleted', { at: ctx.now });
      const takes = tx.sqlite.prepare('SELECT COUNT(*) AS n FROM take WHERE card_id IN (SELECT id FROM card WHERE shot_id = ?)').get(id) as { n: number };
      if (takes.n > 0) throw kineError('locked', 'the shot has takes and cannot be deleted', { at: ctx.now });
      const next = tx.sqlite.prepare('SELECT id, chain_prev AS c FROM shot WHERE scene_id = ? AND (order_key > ? OR (order_key = ? AND id > ?)) ORDER BY order_key, id LIMIT 1').get(row.s, row.k, row.k, id) as { id: string; c: number } | undefined;
      tx.sqlite.prepare('DELETE FROM shot_cut WHERE shot_id = ?').run(id);
      tx.sqlite.prepare('DELETE FROM shot_look WHERE shot_id = ?').run(id);
      tx.sqlite.prepare('DELETE FROM card WHERE shot_id = ?').run(id);
      tx.sqlite.prepare('DELETE FROM shot WHERE id = ?').run(id);
      if (ctx.projectId !== undefined) deleteStage(tx.orm, ctx.projectId, 'shot', id, 'shot');
      const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      if (next !== undefined && next.c === 1) {
        tx.sqlite.prepare('UPDATE shot SET chain_prev = 0 WHERE id = ?').run(next.id);
        open.events.emit([{ type: 'shot.upserted', entityId: next.id, data: { chain_prev: false } }], opts);
      }
      open.events.emit([{ type: 'shot.removed', entityId: id, data: {} }], opts);
      return { id };
    });
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
