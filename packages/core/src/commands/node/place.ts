import { NodePlacePayloadSchema, NodePlaceResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { resolveOverlap } from '../../domain/arrange';
import { defineCommand } from '../define';

/** `node.place` — nearest free spot after a drag stop or first measure (DL-74). Unlisted nodes are not obstacles. */
export const command = defineCommand({
  type: 'node.place',
  payload: NodePlacePayloadSchema,
  result: NodePlaceResultSchema,
  stream: 'project',
  handle(ctx, { id, x, y, nodes }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    if (open.readOnly) throw kineError('locked', 'This film is read-only', { at: ctx.now });
    const me = nodes.find((n) => n.id === id);
    if (me === undefined) throw kineError('invalid_request', `node ${id} is not in nodes`, { at: ctx.now });
    let out = { x, y };
    open.tx((tx) => {
      if (tx.sqlite.prepare('SELECT 1 AS x FROM node WHERE id = ?').get(id) === undefined) {
        throw kineError('invalid_request', `unknown node ${id}`, { at: ctx.now });
      }
      const pos = tx.sqlite.prepare('SELECT x, y FROM node WHERE id = ?');
      const rects = [{ id, x, y, w: me.w, h: me.h }];
      for (const n of nodes) {
        if (n.id === id) continue;
        const p = pos.get(n.id) as { x: number; y: number } | undefined;
        if (p) rects.push({ id: n.id, x: p.x, y: p.y, w: n.w, h: n.h });
      }
      out = resolveOverlap(rects, id);
      tx.sqlite.prepare('UPDATE node SET x = ?, y = ?, updated_at = ? WHERE id = ?').run(out.x, out.y, ctx.now, id);
      open.events.emit([{ type: 'node.upserted', entityId: id, data: { x: out.x, y: out.y, updated_at: ctx.now } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
    });
    return { id, ...out };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
