import { SkillSetEnabledPayloadSchema, SkillSetEnabledResultSchema } from '@kine/schema';
import { setEnabled } from '../../skills/store';
import { saveSkillState, skillFailure, skillRoots, skillState } from '../../skills/service';
import { defineCommand } from '../define';

/** `skill.setEnabled`: applies at once (`skills.disabled`, 11 §3). */
export const command = defineCommand({
  type: 'skill.setEnabled',
  payload: SkillSetEnabledPayloadSchema,
  result: SkillSetEnabledResultSchema,
  stream: 'app',
  handle(ctx, { name, enabled }) {
    const r = setEnabled(skillRoots(ctx), skillState(ctx), name, enabled);
    if (!r.ok) return skillFailure(ctx, r.code);
    saveSkillState(ctx, r.state);
    return { name, enabled };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
