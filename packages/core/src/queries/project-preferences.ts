// project.preferences (V3-T01, DL-111): every common field resolved with value and source, custom fields,
// benchmark, style policy and lock. `profile` is the effective video-type profile.
import { parseBenchmarkJson, parsePreferencesJson, parseStyleLockJson, parseStylePolicyJson, FilmBriefSchema, ProjectPreferencesPayloadSchema, ProjectPreferencesResultSchema, type VideoType } from '@kine/schema';
import { kineError } from '../errors';
import { effectiveProfile } from '../director/profiles';
import { inputsFor, resolvePreferences } from '../project/preferences';
import { defineQuery } from './define';

function briefAspect(text: string | null): string | undefined {
  if (text === null) return undefined;
  try {
    const r = FilmBriefSchema.safeParse(JSON.parse(text));
    return r.success ? r.data.aspectRatio : undefined;
  } catch {
    return undefined;
  }
}

export const query = defineQuery({
  type: 'project.preferences',
  payload: ProjectPreferencesPayloadSchema,
  result: ProjectPreferencesResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const row = open.db.sqlite
      .prepare('SELECT video_type AS v, preferences_json AS p, benchmark_json AS b, style_policy_json AS sp, style_lock_json AS sl, brief_json AS br FROM project')
      .get() as { v: VideoType; p: string; b: string | null; sp: string; sl: string | null; br: string | null };
    const stored = parsePreferencesJson(row.p);
    const profile = effectiveProfile(row.v, stored.profileOverrides);
    return {
      videoType: row.v,
      profile,
      fields: resolvePreferences(stored, inputsFor(profile), briefAspect(row.br)),
      custom: stored.custom.map((c) => ({ key: c.key, label: c.label, value: c.value.value, source: c.value.source })),
      benchmark: parseBenchmarkJson(row.b),
      stylePolicy: parseStylePolicyJson(row.sp),
      styleLock: parseStyleLockJson(row.sl),
    };
  },
});
