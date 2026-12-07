// director.pacing (V12-T04): pacingLint plus timelineCheck over the timeline. Read-only.
import { DirectorPacingPayloadSchema, DirectorPacingResultSchema, parsePreferencesJson, type VideoType } from '@kine/schema';
import { kineError } from '../errors';
import { effectiveProfile } from '../director/profiles';
import { pacingLint } from '../lint/pacing';
import { timelineCheck } from '../timeline/check';
import { readTimeline } from '../timeline/read';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'director.pacing',
  payload: DirectorPacingPayloadSchema,
  result: DirectorPacingResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const { sqlite } = open.db;
    const row = sqlite.prepare('SELECT video_type AS v, preferences_json AS p FROM project').get() as { v: VideoType; p: string };
    const prefs = parsePreferencesJson(row.p);
    const profile = effectiveProfile(row.v, prefs.profileOverrides);
    const lang = prefs.fields.language?.value;
    const tl = readTimeline(sqlite, payload.sceneId === undefined ? {} : { sceneId: payload.sceneId });
    return { findings: [...pacingLint(tl, profile, typeof lang === 'string' ? lang : null), ...timelineCheck(tl)] };
  },
});
