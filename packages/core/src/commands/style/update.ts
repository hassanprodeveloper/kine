// style.update (03 §3, DL-15): replaces `project.style_json` and emits `project.updated {style}`.
// No node is created or touched (W1: the canvas has no Style node).
import { StyleUpdatePayloadSchema, StyleUpdateResultSchema } from '@kine/schema';
import { normalizeStyle } from '../../domain/style';
import { defineCommand } from '../define';
import { recordInverse } from '../../history/stack';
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
      const style = normalizeStyle(input.style);
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      const prior = (tx.sqlite.prepare('SELECT style_json AS s FROM project').get() as { s: string | null }).s;
      tx.sqlite.prepare('UPDATE project SET style_json = ?, updated_at = ?').run(JSON.stringify(style), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { style } }], emitCtx);
      if (prior !== null) recordInverse(open, 'style.update', { type: 'style.update', payload: { style: JSON.parse(prior) } }, { type: 'style.update', payload: { style } });
      return {};
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
