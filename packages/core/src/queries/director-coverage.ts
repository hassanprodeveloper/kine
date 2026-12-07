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
    const scenes = sqlite.prepare('SELECT plan_json AS j, sequence_id AS q FROM scene WHERE plan_json IS NOT NULL ORDER BY order_key, id').all() as { j: string; q: string }[];
    const plans: ScenePlan[] = scenes.map((r) => ScenePlanSchema.parse(JSON.parse(r.j)));
    // One group per real sequence (DL-106), in film order.
    const groups = new Map<string, number[]>();
    scenes.forEach((r, i) => groups.set(r.q, [...(groups.get(r.q) ?? []), i]));
    return coverageLint(plans, profile, [...groups].map(([sequenceId, idx]) => ({ sequenceId, plans: idx })));
  },
});
