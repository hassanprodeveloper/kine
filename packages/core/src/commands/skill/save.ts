import { SkillSavePayloadSchema, SkillSaveResultSchema } from '@kine/schema';
import { saveSkill } from '../../skills/store';
import { saveSkillState, skillFailure, skillRoots, skillState } from '../../skills/service';
import { defineCommand } from '../define';

/** `skill.save`: create, edit or rename (11 §4). Writes `SKILL.md`; other frontmatter keys and files stay. */
export const command = defineCommand({
  type: 'skill.save',
  payload: SkillSavePayloadSchema,
  result: SkillSaveResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    const r = await saveSkill(skillRoots(ctx), skillState(ctx), p, new Date(ctx.now).toISOString());
    if (!r.ok) return skillFailure(ctx, r.code);
    saveSkillState(ctx, r.state);
    return { name: r.name, warnings: r.warnings };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
