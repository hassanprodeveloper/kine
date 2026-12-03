// subject.update (03 §3): only the fields present change. A user edit sets `source: 'user'` and recomputes `missing`
// from the value (Q-2-10); the slug and folder are fixed at creation (10 §1).
import { SubjectFieldsSchema, SubjectUpdatePayloadSchema, SubjectUpdateResultSchema } from '@kine/schema';
import { applyFieldEdits } from '../../domain/subjects';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'subject.update',
  payload: SubjectUpdatePayloadSchema,
  result: SubjectUpdateResultSchema,
  stream: 'project',
  handle(ctx, { subjectId, name, fields }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT name, fields_json FROM subject WHERE id = ? AND deleted_at IS NULL').get(subjectId) as
        | { name: string; fields_json: string }
        | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown subject ${subjectId}`, { at: ctx.now });
      const patch: { name?: string; fields?: ReturnType<typeof applyFieldEdits> } = {};
      if (name !== undefined && name !== row.name) patch.name = name;
      if (fields !== undefined) {
        const next = applyFieldEdits(SubjectFieldsSchema.parse(JSON.parse(row.fields_json)), fields);
        if (JSON.stringify(next) !== row.fields_json) patch.fields = next;
      }
      if (patch.name === undefined && patch.fields === undefined) return { subjectId };
      tx.sqlite
        .prepare('UPDATE subject SET name = ?, fields_json = ? WHERE id = ?')
        .run(patch.name ?? row.name, patch.fields !== undefined ? JSON.stringify(patch.fields) : row.fields_json, subjectId);
      open.events.emit([{ type: 'subject.upserted', entityId: subjectId, data: patch }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { subjectId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
