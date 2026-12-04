// shot.preflight (03 §3, Q-2-49; B-M6, C-06): free, pure read of what Generate would hit for a shot: the model manifest rules for
// the request `card.generate` builds, plus prompt lint on the text the shot would send (lint only warns, 05 §6a). No provider call,
// no LLM run, no write, no event.
import { ShotPreflightPayloadSchema, ShotPreflightResultSchema, type PreflightIssueDto } from '@kine/schema';
import { resolveVideoModelFor } from '../../domain/video-model';
import { kineError, KineErrorException } from '../../errors';
import { lintPrompt } from '../../lint/prompt';
import { shotFormatContext } from '../../prompt/context';
import { formatShotPrompt } from '../../prompt/format';
import { defaultRequest, evaluateRules } from '../../providers/rules';
import { defineCommand } from '../define';
import { durationProblem } from './create';

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;

export const command = defineCommand({
  type: 'shot.preflight',
  payload: ShotPreflightPayloadSchema,
  result: ShotPreflightResultSchema,
  stream: 'project',
  handle(ctx, { shotId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const row = sqlite.prepare('SELECT duration_sec AS d, model_id AS m, settings_json AS s FROM shot WHERE id = ?').get(shotId) as
      | { d: number; m: string | null; s: string }
      | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
    const manifest = resolveVideoModelFor(ctx.engine, sqlite, row.m);

    // The request as card.generate builds it: manifest defaults, the shot's settings, the shot's duration.
    const base = defaultRequest(manifest);
    const params: Record<string, unknown> = { ...base.params, ...(JSON.parse(row.s) as Record<string, unknown>) };
    if (manifest.params.some((p) => p.key === 'duration')) params.duration = row.d;
    const issues: PreflightIssueDto[] = evaluateRules(manifest, { ...base, params }).map((i) => ({
      ruleId: i.ruleId,
      severity: i.severity,
      message: i.message,
      ...(i.set !== undefined ? { set: i.set } : {}),
    }));

    // A duration outside the manifest's capabilities (range, allowed list, step) blocks, as shot.create refuses it.
    const dur = durationProblem(manifest, row.d);
    if (dur !== null && !issues.some((i) => i.severity === 'block' && i.message === dur)) issues.push({ ruleId: 'duration', severity: 'block', message: dur });

    const built = shotFormatContext(sqlite, shotId, manifest);
    if (built === null) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
    const { spec, cuts, ctx: fctx } = built;
    try {
      const formatted = formatShotPrompt(spec, cuts, fctx);
      for (const l of lintPrompt(formatted, { manifest, refs: fctx.refs })) {
        issues.push({ ruleId: `lint.${l.code}`, severity: 'warn', message: l.message });
      }
    } catch (e) {
      if (!(e instanceof KineErrorException) || e.kine.code !== 'preflight_failed') throw e;
      issues.push({ ruleId: 'prompt.too_long', severity: 'block', message: e.kine.message });
    }
    return { issues };
  },
});
