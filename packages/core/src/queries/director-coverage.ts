// director.coverage (V6-T06, DL-112): advisory coverage and variety warnings over every scene plan and the effective profile. Read-only.
import { DirectorCoveragePayloadSchema, DirectorCoverageResultSchema, ScenePlanSchema, parsePreferencesJson, type ScenePlan, type VideoType } from '@kine/schema';
import { kineError } from '../errors';
import { effectiveProfile } from '../director/profiles';
import { coverageLint } from '../lint/coverage';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'director.coverage',
  payload: DirectorCoveragePayloadSchema,
  result: DirectorCoverageResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const { sqlite } = open.db;
    const row = sqlite.prepare('SELECT video_type AS v, preferences_json AS p FROM project').get() as { v: VideoType; p: string };
    const profile = effectiveProfile(row.v, parsePreferencesJson(row.p).profileOverrides);
    const plans: ScenePlan[] = (sqlite.prepare('SELECT plan_json AS j FROM scene WHERE plan_json IS NOT NULL ORDER BY order_key').all() as { j: string }[]).map((r) => ScenePlanSchema.parse(JSON.parse(r.j)));
    // No sequence table yet (DL-106): the whole film is one implicit sequence.
    return coverageLint(plans, profile, [{ sequenceId: null, plans: plans.map((_, i) => i) }]);
  },
});
