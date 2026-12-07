// director.sound (V12-T02): advisory sound-plan findings over every scene and the effective profile. Read-only.
import { DirectorSoundPayloadSchema, DirectorSoundResultSchema, parsePreferencesJson, type VideoType } from '@kine/schema';
import { kineError } from '../errors';
import { effectiveProfile } from '../director/profiles';
import { readCuts } from '../domain/shot-cuts';
import { soundLint, type SoundLintScene } from '../lint/sound';
import { readSoundPlan } from '../scene/sound-plan';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'director.sound',
  payload: DirectorSoundPayloadSchema,
  result: DirectorSoundResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const { sqlite } = open.db;
    const row = sqlite.prepare('SELECT video_type AS v, preferences_json AS p FROM project').get() as { v: VideoType; p: string };
    const profile = effectiveProfile(row.v, parsePreferencesJson(row.p).profileOverrides);
    const scenes = sqlite.prepare('SELECT id, slugline FROM scene ORDER BY order_key').all() as { id: string; slugline: string | null }[];
    const input: SoundLintScene[] = scenes.map((s) => ({
      sceneId: s.id,
      slugline: s.slugline,
      shots: (sqlite.prepare('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key').all(s.id) as { id: string }[]).map((h) => ({
        shotId: h.id,
        cutOrds: (readCuts(sqlite, h.id) ?? []).map((c) => c.ord),
      })),
      plan: readSoundPlan(sqlite, s.id),
    }));
    return { findings: soundLint(input, profile) };
  },
});
