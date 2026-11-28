// style.update (03 §3, DL-15): replaces `project.style_json`, creates the root style node first if it is missing
// (node-first, idem `style`, Q-2-16) and emits `project.updated {style}`.
import { StyleUpdatePayloadSchema, StyleUpdateResultSchema } from '@kine/schema';
import { ensureStyleNode, normalizeStyle } from '../../domain/style';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'style.update',
  payload: StyleUpdatePayloadSchema,
  result: StyleUpdateResultSchema,
  stream: 'project',
  handle(ctx, input) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const node = ensureStyleNode(tx, { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) });
      const style = normalizeStyle(input.style);
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      tx.sqlite.prepare('UPDATE project SET style_json = ?, updated_at = ?').run(JSON.stringify(style), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { style } }], emitCtx);
      return { nodeId: node.nodeId };
    });
  },
});
