// subject.create (03 §3, Q-2-12, Q-2-44): node-first. One transaction writes the `sheet:<subjectId>` node, the subject,
// its `default` look and the look's `sheet` card; the look folder is created after the commit (Q-2-14).
import { SubjectCreatePayloadSchema, SubjectCreateResultSchema } from '@kine/schema';
import { assertDesignKeys, createSubjectWithDefaultLook, userFields } from '../../domain/subjects';
import { ensureSheetFolder } from '../../storage/sheet-path';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'subject.create',
  payload: SubjectCreatePayloadSchema,
  result: SubjectCreateResultSchema,
  stream: 'project',
  handle(ctx, { kind, name, fields }) {
    const open = openUnlockedProject(ctx);
    assertDesignKeys(kind, fields ?? {}, ctx.now);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const created = open.tx((tx) =>
      createSubjectWithDefaultLook(tx, { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) }, { kind, name, fields: userFields(fields ?? {}) }),
    );
    ensureSheetFolder(open.root, created.sheetFolder);
    return { subjectId: created.subjectId, nodeId: created.nodeId, lookId: created.lookId, cardId: created.cardId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
