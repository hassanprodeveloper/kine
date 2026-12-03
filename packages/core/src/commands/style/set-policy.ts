// style.setPolicy (V3-T04, DL-104): merges the given flags into `project.style_policy_json` and emits `project.updated {stylePolicy}`.
// Nothing reads it yet; the V7 formatter does (05 §6).
import { StyleSetPolicyPayloadSchema, StyleSetPolicyResultSchema, type StylePolicy } from '@kine/schema';
import { stylePolicyOf } from '../../domain/style-policy';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'style.setPolicy',
  payload: StyleSetPolicyPayloadSchema,
  result: StyleSetPolicyResultSchema,
  stream: 'project',
  handle(ctx, input) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const prior = stylePolicyOf(tx.sqlite);
      const stylePolicy: StylePolicy = {
        inAssetImages: input.inAssetImages ?? prior.inAssetImages,
        inVideoPrompts: input.inVideoPrompts ?? prior.inVideoPrompts,
      };
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      tx.sqlite.prepare('UPDATE project SET style_policy_json = ?, updated_at = ?').run(JSON.stringify(stylePolicy), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { stylePolicy } }], emitCtx);
      return { stylePolicy };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
