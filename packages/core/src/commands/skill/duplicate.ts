import { SkillDuplicatePayloadSchema, SkillDuplicateResultSchema } from '@kine/schema';
import { duplicateSkill } from '../../skills/store';
import { saveSkillState, skillFailure, skillRoots, skillState } from '../../skills/service';
import { defineCommand } from '../define';

/** `skill.duplicate`: a Yours copy named `<name>-copy`, `-copy-2`… (11 §4); also how a built-in becomes editable. */
export const command = defineCommand({
  type: 'skill.duplicate',
  payload: SkillDuplicatePayloadSchema,
  result: SkillDuplicateResultSchema,
  stream: 'app',
  async handle(ctx, { name }) {
    const r = await duplicateSkill(skillRoots(ctx), skillState(ctx), name, new Date(ctx.now).toISOString());
    if (!r.ok) return skillFailure(ctx, r.code);
    saveSkillState(ctx, r.state);
    return { name: r.name };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
