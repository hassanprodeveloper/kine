import { SkillScanPayloadSchema, SkillScanResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

/** `skill.scan {refresh?}`: reads the Claude Code skills read-only and updates the index (18 §6); starts triage in the background when skills are pending. */
export const command = defineCommand({
  type: 'skill.scan',
  payload: SkillScanPayloadSchema,
  result: SkillScanResultSchema,
  stream: 'app',
  async handle(ctx, { refresh }) {
    const r = await ctx.engine.get('skillIndex').scan(refresh === undefined ? {} : { refresh });
    if (r.ran && r.counts.pending > 0) void ctx.engine.get('skillTriage').run(); // not awaited (18 §6)
    return { counts: r.counts, sources: r.sources };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
