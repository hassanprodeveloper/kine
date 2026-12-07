// scene.styleOverride (03 §3, Q-2-16): writes `scene.style_override_json`; `null` (or a block with no field) clears
// it. The override replaces the project style for that scene's prompts (Q-2-2). Unknown scene -> invalid_request (Q-1-90).
import { SceneStyleOverridePayloadSchema, SceneStyleOverrideResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { normalizeStyle } from '../../domain/style';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.styleOverride',
  payload: SceneStyleOverridePayloadSchema,
  result: SceneStyleOverrideResultSchema,
  stream: 'project',
  handle(ctx, input) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const found = tx.sqlite.prepare('SELECT approved_at AS a FROM scene WHERE id = ?').get(input.sceneId) as { a: number | null } | undefined;
      if (found === undefined) throw kineError('invalid_request', `unknown scene ${input.sceneId}`, { at: ctx.now });
      if (found.a !== null) throw kineError('locked', 'the scene is approved: its film look cannot change', { at: ctx.now });
      const block = input.style === null ? {} : normalizeStyle(input.style);
      const style = Object.keys(block).length === 0 ? null : block;
      tx.sqlite.prepare('UPDATE scene SET style_override_json = ? WHERE id = ?').run(style === null ? null : JSON.stringify(style), input.sceneId);
      open.events.emit([{ type: 'scene.upserted', entityId: input.sceneId, data: { style_override: style } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { sceneId: input.sceneId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
