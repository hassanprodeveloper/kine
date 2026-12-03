import { SkillImportPayloadSchema, SkillImportResultSchema } from '@kine/schema';
import { importSkill } from '../../skills/store';
import { saveSkillState, skillFailure, skillRoots, skillState } from '../../skills/service';
import { defineCommand } from '../define';

/** `skill.import`: copies one picked skill folder into the store (11 §4); `skills.added` gets the new name. */
export const command = defineCommand({
  type: 'skill.import',
  payload: SkillImportPayloadSchema,
  result: SkillImportResultSchema,
  stream: 'app',
  async handle(ctx, { path }) {
    const r = await importSkill(skillRoots(ctx), skillState(ctx), path, new Date(ctx.now).toISOString());
    if (!r.ok) return skillFailure(ctx, r.code);
    saveSkillState(ctx, r.state);
    return { name: r.name };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
