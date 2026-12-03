import { NodeUpdatePayloadSchema, NodeUpdateResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { recordInverse } from '../../history/stack';
import { defineCommand } from '../define';

/** `node.update {id, x, y}` — position commit after a drag (13 §8, 03 §3). Undoable (04 §9). */
export const command = defineCommand({
  type: 'node.update',
  payload: NodeUpdatePayloadSchema,
  result: NodeUpdateResultSchema,
  stream: 'project',
  handle(ctx, { id, x, y }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    if (open.readOnly) throw kineError('locked', 'This film is read-only', { at: ctx.now });
    open.tx((tx) => {
      const old = tx.sqlite.prepare('SELECT x, y FROM node WHERE id = ?').get(id) as { x: number; y: number } | undefined;
      const changed = tx.sqlite.prepare('UPDATE node SET x = ?, y = ?, updated_at = ? WHERE id = ?').run(x, y, ctx.now, id).changes;
      if (changed === 0) throw kineError('invalid_request', `unknown node ${id}`, { at: ctx.now });
      open.events.emit([{ type: 'node.upserted', entityId: id, data: { x, y, updated_at: ctx.now } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      if (old !== undefined) recordInverse(open, 'node.update', { type: 'node.update', payload: { id, ...old } }, { type: 'node.update', payload: { id, x, y } });
    });
    return { id };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
