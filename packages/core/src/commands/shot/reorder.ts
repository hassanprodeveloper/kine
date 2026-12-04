// shot.reorder (03 §3, B-M1): moves one shot behind `after` (`null` = first) within its scene by writing one fractional
// `order_key`. `chain_prev` is cleared on the moved shot and on the shots that now follow its old and new places; undo
// restores the order only, the cleared flags stay cleared (re-chain with `shot.setChain`).
import { ShotReorderPayloadSchema, ShotReorderResultSchema } from '@kine/schema';
import { orderKeyBetween } from '../../domain/order-key';
import { kineError } from '../../errors';
import { recordInverse } from '../../history/stack';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'shot.reorder',
  payload: ShotReorderPayloadSchema,
  result: ShotReorderResultSchema,
  stream: 'project',
  handle(ctx, { id, after }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const me = tx.sqlite.prepare('SELECT scene_id AS s, status, approved_at AS a FROM shot WHERE id = ?').get(id) as { s: string; status: string; a: number | null } | undefined;
      if (me === undefined) throw kineError('invalid_request', `unknown shot ${id}`, { at: ctx.now });
      if (me.a !== null || me.status === 'approved') throw kineError('locked', 'the shot is approved and cannot be moved', { at: ctx.now });
      const all = tx.sqlite.prepare('SELECT id, order_key AS k, chain_prev AS c FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(me.s) as { id: string; k: string; c: number }[];
      if (after === id) return { id };
      if (after !== null && !all.some((s) => s.id === after)) throw kineError('invalid_request', `shot ${after} is not in the same scene`, { at: ctx.now });
      const oldAt = all.findIndex((s) => s.id === id);
      const others = all.filter((s) => s.id !== id);
      const at = after === null ? -1 : others.findIndex((s) => s.id === after);
      // Already behind `after`: nothing to change.
      if (at === oldAt - 1) return { id };
      const lo = at < 0 ? null : others[at]!.k;
      const hi = others[at + 1]?.k ?? null;
      const orderKey = orderKeyBetween(lo, hi);
      tx.sqlite.prepare('UPDATE shot SET order_key = ? WHERE id = ?').run(orderKey, id);
      const clear = new Set<string>([id]);
      const oldNext = all[oldAt + 1];
      if (oldNext !== undefined) clear.add(oldNext.id);
      const newNext = others[at + 1];
      if (newNext !== undefined) clear.add(newNext.id);
      const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      for (const sid of clear) {
        if (all.find((s) => s.id === sid)!.c !== 1) continue;
        tx.sqlite.prepare('UPDATE shot SET chain_prev = 0 WHERE id = ?').run(sid);
        open.events.emit([{ type: 'shot.upserted', entityId: sid, data: { chain_prev: false } }], opts);
      }
      open.events.emit([{ type: 'shot.reordered', entityId: id, data: { order_key: orderKey } }], opts);
      recordInverse(open, 'shot.reorder', { type: 'shot.reorder', payload: { id, after: all[oldAt - 1]?.id ?? null } }, { type: 'shot.reorder', payload: { id, after } });
      return { id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
