// director.story (V5-T03, DL-121): advisory story findings over the stored treatment and the effective profile. Read-only.
import { DirectorStoryPayloadSchema, DirectorStoryResultSchema, parsePreferencesJson, type VideoType } from '@kine/schema';
import { kineError } from '../errors';
import { effectiveProfile } from '../director/profiles';
import { storyLint } from '../lint/story';
import { readTreatment } from '../treatment/store';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'director.story',
  payload: DirectorStoryPayloadSchema,
  result: DirectorStoryResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const file = readTreatment(open.root);
    if (file === null) return { findings: [] };
    const row = open.db.sqlite.prepare('SELECT video_type AS v, preferences_json AS p FROM project').get() as { v: VideoType; p: string };
    const profile = effectiveProfile(row.v, parsePreferencesJson(row.p).profileOverrides);
    return { findings: storyLint(file.treatment, profile) };
  },
});
