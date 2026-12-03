import { CanvasArrangePayloadSchema, CanvasArrangeResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { arrange } from '../../domain/arrange';
import { defineCommand } from '../define';

/** `canvas.arrange` — Tidy up (DL-74): dagre layout of the root-canvas nodes; sizes and edges come from the renderer. */
export const command = defineCommand({
  type: 'canvas.arrange',
  payload: CanvasArrangePayloadSchema,
  result: CanvasArrangeResultSchema,
  stream: 'project',
  handle(ctx, { nodes, edges }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    if (open.readOnly) throw kineError('locked', 'This film is read-only', { at: ctx.now });
    let moved = 0;
    open.tx((tx) => {
      const rows = tx.sqlite
        .prepare("SELECT id, type, x, y FROM node WHERE canvas = 'root' ORDER BY created_at, id")
        .all() as { id: string; type: string; x: number; y: number }[];
      const size = new Map(nodes.map((n) => [n.id, n]));
      const known = rows.filter((r) => size.has(r.id));
      const input = known.map((r, order) => ({ id: r.id, kind: r.type, w: size.get(r.id)!.w, h: size.get(r.id)!.h, order }));
      const old = new Map(known.map((r) => [r.id, r]));
      const update = tx.sqlite.prepare('UPDATE node SET x = ?, y = ?, updated_at = ? WHERE id = ?');
      const changed: { id: string; x: number; y: number }[] = [];
      for (const p of arrange(input, edges)) {
        const o = old.get(p.id)!;
        if (o.x === p.x && o.y === p.y) continue;
        update.run(p.x, p.y, ctx.now, p.id);
        changed.push(p);
      }
      moved = changed.length;
      if (changed.length > 0) {
        open.events.emit(
          changed.map((p) => ({ type: 'node.upserted' as const, entityId: p.id, data: { x: p.x, y: p.y, updated_at: ctx.now } })),
          { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
        );
      }
    });
    return { moved };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
