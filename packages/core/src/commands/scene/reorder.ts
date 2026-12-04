// scene.reorder (03 §3, 02 §1 "Ordering"): moves one scene behind `after` (`null` = the front) by writing a single new
// fractional `order_key`; no other row changes. A move onto the scene's own place changes and announces nothing.
import { SceneReorderPayloadSchema, SceneReorderResultSchema } from '@kine/schema';
import { orderKeyBetween } from '../../domain/order-key';
import { sequenceOfPlace, syncSequences } from '../../domain/sequences';
import { kineError } from '../../errors';
import { recordInverse } from '../../history/stack';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.reorder',
  payload: SceneReorderPayloadSchema,
  result: SceneReorderResultSchema,
  stream: 'project',
  handle(ctx, { id, after }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const all = tx.sqlite.prepare('SELECT id, order_key AS k, sequence_id FROM scene ORDER BY order_key, id').all() as { id: string; k: string; sequence_id: string }[];
      const me = all.find((s) => s.id === id);
      if (me === undefined) throw kineError('invalid_request', `unknown scene ${id}`, { at: ctx.now });
      const approved = tx.sqlite.prepare('SELECT approved_at AS a FROM scene WHERE id = ?').get(id) as { a: number | null };
      if (approved.a !== null) throw kineError('locked', 'the scene is approved and cannot be moved', { at: ctx.now });
      if (after === id) return { id, orderKey: me.k };
      const others = all.filter((s) => s.id !== id);
      let lo: string | null = null;
      let hi: string | null = others[0]?.k ?? null;
      if (after !== null) {
        const at = others.findIndex((s) => s.id === after);
        if (at < 0) throw kineError('invalid_request', `unknown scene ${after}`, { at: ctx.now });
        lo = others[at]!.k;
        hi = others[at + 1]?.k ?? null;
      }
      // Already between its new neighbours: the order is right, keep the key.
      if ((lo === null || lo < me.k) && (hi === null || me.k < hi)) return { id, orderKey: me.k };
      const orderKey = orderKeyBetween(lo, hi);
      const prev = all[all.findIndex((s) => s.id === id) - 1];
      const sequenceId = sequenceOfPlace(others, after);
      tx.sqlite.prepare('UPDATE scene SET order_key = ?, sequence_id = ? WHERE id = ?').run(orderKey, sequenceId, id);
      recordInverse(open, 'scene.reorder', { type: 'scene.reorder', payload: { id, after: prev?.id ?? null } }, { type: 'scene.reorder', payload: { id, after } });
      const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      open.events.emit([{ type: 'scene.reordered', entityId: id, data: { order_key: orderKey } }], opts);
      if (sequenceId !== me.sequence_id) open.events.emit([{ type: 'scene.upserted', entityId: id, data: { sequence_id: sequenceId } }], opts);
      const seqEvents = syncSequences(tx.sqlite);
      if (seqEvents.length > 0) open.events.emit(seqEvents, opts);
      return { id, orderKey };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
