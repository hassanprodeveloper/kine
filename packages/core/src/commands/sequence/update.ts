// sequence.update (03 §3 `sequence`): rename a sequence, set or clear its act label, set its summary.
import { SequenceUpdatePayloadSchema, SequenceUpdateResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'sequence.update',
  payload: SequenceUpdatePayloadSchema,
  result: SequenceUpdateResultSchema,
  stream: 'project',
  handle(ctx, { sequenceId, title, actLabel, summary }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT title, act_label AS a, summary FROM sequence WHERE id = ?').get(sequenceId) as { title: string; a: string | null; summary: string } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown sequence ${sequenceId}`, { at: ctx.now });
      const data: { title?: string; act_label?: string | null; summary?: string } = {};
      if (title !== undefined && title !== row.title) data.title = title;
      if (actLabel !== undefined && actLabel !== row.a) data.act_label = actLabel;
      if (summary !== undefined && summary !== row.summary) data.summary = summary;
      if (Object.keys(data).length === 0) return { sequenceId };
      tx.sqlite
        .prepare('UPDATE sequence SET title = ?, act_label = ?, summary = ? WHERE id = ?')
        .run(data.title ?? row.title, data.act_label !== undefined ? data.act_label : row.a, data.summary ?? row.summary, sequenceId);
      open.events.emit([{ type: 'sequence.upserted', entityId: sequenceId, data }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { sequenceId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
