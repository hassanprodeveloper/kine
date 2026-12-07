import { SkillScanPayloadSchema, SkillScanResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

/** `skill.scan {refresh?}`: reads the Claude Code skills read-only and updates the index (18 §6); never runs triage here. */
export const command = defineCommand({
  type: 'skill.scan',
  payload: SkillScanPayloadSchema,
  result: SkillScanResultSchema,
  stream: 'app',
  async handle(ctx, { refresh }) {
    const r = await ctx.engine.get('skillIndex').scan(refresh === undefined ? {} : { refresh });
    return { counts: r.counts, sources: r.sources };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
