// look.create (03 §3): one transaction writes the look and its `sheet` card (slug unique within the subject, `-2`);
// the look folder is created after the commit (Q-2-14).
import { LookCreatePayloadSchema, LookCreateResultSchema } from '@kine/schema';
import { createLook } from '../../domain/subjects';
import { ensureSheetFolder } from '../../storage/sheet-path';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'look.create',
  payload: LookCreatePayloadSchema,
  result: LookCreateResultSchema,
  stream: 'project',
  handle(ctx, { subjectId, name, description, variantKind }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const created = open.tx((tx) =>
      createLook(tx, { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) }, { subjectId, name, ...(description !== undefined ? { description } : {}), ...(variantKind !== undefined ? { variantKind } : {}) }),
    );
    ensureSheetFolder(open.root, created.sheetFolder);
    return { lookId: created.lookId, cardId: created.cardId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
