import { SkillDeletePayloadSchema, SkillDeleteResultSchema } from '@kine/schema';
import { deleteGuard, stateAfterDelete } from '../../skills/store';
import { saveSkillState, skillFailure, skillRoots, skillState } from '../../skills/service';
import { defineCommand } from '../define';

/** `skill.delete`: the folder goes to the OS trash through the host (11 §2); the renderer confirmed first. */
export const command = defineCommand({
  type: 'skill.delete',
  payload: SkillDeletePayloadSchema,
  result: SkillDeleteResultSchema,
  stream: 'app',
  async handle(ctx, { name }) {
    const g = deleteGuard(skillRoots(ctx), name);
    if (g === 'built_in' || g === 'not_found') return skillFailure(ctx, g);
    await ctx.engine.get('hostRpc').call('shell.trashItem', { absPath: g });
    saveSkillState(ctx, stateAfterDelete(skillState(ctx), name));
    return { name };
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
