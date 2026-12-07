// subject.update (03 §3): only the fields present change. A user edit sets `source: 'user'` and recomputes `missing`
// from the value (Q-2-10); the slug and folder are fixed at creation (10 §1).
import { SubjectFieldsSchema, SubjectUpdatePayloadSchema, SubjectUpdateResultSchema, type SubjectKind } from '@kine/schema';
import { applyFieldEdits, assertDesignKeys } from '../../domain/subjects';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { recordInverse } from '../../history/stack';
import { invalidateForSubject } from '../../stages/invalidate';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'subject.update',
  payload: SubjectUpdatePayloadSchema,
  result: SubjectUpdateResultSchema,
  stream: 'project',
  handle(ctx, { subjectId, name, fields }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT name, kind, fields_json FROM subject WHERE id = ? AND deleted_at IS NULL').get(subjectId) as
        | { name: string; kind: SubjectKind; fields_json: string }
        | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown subject ${subjectId}`, { at: ctx.now });
      if (fields !== undefined) assertDesignKeys(row.kind, fields, ctx.now);
      const patch: { name?: string; fields?: ReturnType<typeof applyFieldEdits> } = {};
      if (name !== undefined && name !== row.name) patch.name = name;
      if (fields !== undefined) {
        const next = applyFieldEdits(SubjectFieldsSchema.parse(JSON.parse(row.fields_json)), fields);
        if (JSON.stringify(next) !== row.fields_json) patch.fields = next;
      }
      if (patch.name === undefined && patch.fields === undefined) return { subjectId };
      const oldFields = SubjectFieldsSchema.parse(JSON.parse(row.fields_json));
      const back: { name?: string; fields?: Record<string, string | null> } = {};
      const fwd: { name?: string; fields?: Record<string, string | null> } = {};
      if (patch.name !== undefined) {
        back.name = row.name;
        fwd.name = patch.name;
      }
      if (patch.fields !== undefined && fields !== undefined) {
        back.fields = {};
        fwd.fields = {};
        for (const k of Object.keys(fields)) if (fields[k as keyof typeof fields] !== undefined) {
          back.fields[k] = oldFields[k]?.value ?? null;
          fwd.fields[k] = fields[k as keyof typeof fields] ?? null;
        }
      }
      recordInverse(open, 'subject.update', { type: 'subject.update', payload: { subjectId, ...back } }, { type: 'subject.update', payload: { subjectId, ...fwd } });
      tx.sqlite
        .prepare('UPDATE subject SET name = ?, fields_json = ? WHERE id = ?')
        .run(patch.name ?? row.name, patch.fields !== undefined ? JSON.stringify(patch.fields) : row.fields_json, subjectId);
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      open.events.emit([{ type: 'subject.upserted', entityId: subjectId, data: patch }], emitCtx);
      // A design-card change outdates the shots using the subject's looks (DL-109); a name-only edit does not.
      if (patch.fields !== undefined && ctx.projectId !== undefined) invalidateForSubject(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, subjectId);
      return { subjectId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
