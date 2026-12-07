// director.review (V12-T05, DL-118): one `director.review` run over the film's context, returned as is. Nothing is stored but the `llm_run` and
// its result file; no entity changes. A film with no scenes is refused `no_scenes:` before any run. The context holds no script text and no frames.
import {
  DirectorReviewPayloadSchema,
  DirectorReviewResultSchema,
  DIRECTOR_REVIEW_MAX_SCENES,
  FilmBriefSchema,
  parsePreferencesJson,
  ScenePlanSchema,
  type DirectorReviewInput,
  type DirectorReviewOutput,
  type VideoType,
} from '@kine/schema';
import { effectiveProfile } from '../../director/profiles';
import { readCuts } from '../../domain/shot-cuts';
import { KineErrorException, kineError } from '../../errors';
import { coverageLint } from '../../lint/coverage';
import { pacingLint } from '../../lint/pacing';
import { soundLint, type SoundLintScene } from '../../lint/sound';
import { DIRECTOR_REVIEW_STEP_ID } from '../../llm/steps/director-review';
import { readReviewRecord } from '../../review/record';
import { readSoundPlan } from '../../scene/sound-plan';
import { timelineCheck } from '../../timeline/check';
import { readTimeline } from '../../timeline/read';
import type { ProjectDb } from '../../project/db';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

type Sqlite = ProjectDb['sqlite'];

/** Reads the review context from the project db (no script text, no frames). Returns null when the film has no scenes. */
export function buildDirectorReviewInput(sqlite: Sqlite, nodeId: string): DirectorReviewInput | null {
  const scenes = sqlite.prepare('SELECT id, slugline, summary, plan_json AS p FROM scene ORDER BY order_key, id').all() as { id: string; slugline: string | null; summary: string | null; p: string | null }[];
  if (scenes.length === 0) return null;
  const proj = sqlite.prepare('SELECT video_type AS v, preferences_json AS p, brief_json AS b FROM project').get() as { v: VideoType; p: string | null; b: string | null } | undefined;
  const prefs = parsePreferencesJson(proj?.p ?? null);
  const profile = effectiveProfile(proj?.v ?? 'custom', prefs.profileOverrides);
  const brief = proj?.b == null ? null : FilmBriefSchema.safeParse(JSON.parse(proj.b));

  const plans = scenes.map((s) => (s.p === null ? null : ScenePlanSchema.parse(JSON.parse(s.p))));
  const shotsOf = (sceneId: string) => sqlite.prepare('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(sceneId) as { id: string }[];
  const soundPlans = scenes.map((s) => readSoundPlan(sqlite, s.id));
  const failed = (sceneId: string): number => {
    const takes = sqlite
      .prepare("SELECT t.id FROM take t JOIN card c ON c.id = t.card_id JOIN shot sh ON sh.id = c.shot_id WHERE sh.scene_id = ? AND c.kind = 'shot_video'")
      .all(sceneId) as { id: string }[];
    return takes.filter((t) => readReviewRecord(sqlite, t.id).review?.pass === false).length;
  };

  const present = plans.flatMap((p) => (p === null ? [] : [p]));
  const coverage = coverageLint(present, profile, [{ sequenceId: null, plans: present.map((_, i) => i) }]);
  const lintScenes: SoundLintScene[] = scenes.map((s, i) => ({
    sceneId: s.id,
    slugline: s.slugline,
    shots: shotsOf(s.id).map((h) => ({ shotId: h.id, cutOrds: (readCuts(sqlite, h.id) ?? []).map((c) => c.ord) })),
    plan: soundPlans[i] ?? null,
  }));
  const lang = prefs.fields.language?.value;
  const tl = readTimeline(sqlite, {});

  const shown = scenes.slice(0, DIRECTOR_REVIEW_MAX_SCENES);
  return {
    nodeId,
    brief: brief !== null && brief.success ? brief.data : null,
    videoType: profile.label,
    profile: { soundRules: [...profile.soundRules], shotRules: [...profile.shotRules], pacing: { ...profile.pacing }, checks: [...profile.checks] },
    scenes: shown.map((s, i) => {
      const sp = soundPlans[i] ?? null;
      return {
        sceneId: s.id,
        slugline: s.slugline,
        summary: s.summary === null ? null : s.summary.slice(0, 300),
        planIntent: plans[i]?.intent ?? null,
        sound: sp === null ? null : { ambience: sp.ambience, musicState: sp.music.state, silenceCount: sp.silences.length },
        failedReviewCount: failed(s.id),
      };
    }),
    scenesNotShown: scenes.length - shown.length,
    findings: [
      ...coverage.warnings.map((w) => ({ area: 'coverage' as const, message: w.message })),
      ...soundLint(lintScenes, profile).map((f) => ({ area: 'sound' as const, message: f.message })),
      ...[...pacingLint(tl, profile, typeof lang === 'string' ? lang : null), ...timelineCheck(tl)].map((f) => ({ area: 'pacing' as const, message: f.message })),
    ],
    sceneIds: scenes.map((s) => s.id),
    shotIds: scenes.flatMap((s) => shotsOf(s.id).map((h) => h.id)),
  };
}

export const command = defineCommand({
  type: 'director.review',
  payload: DirectorReviewPayloadSchema,
  result: DirectorReviewResultSchema,
  stream: 'project',
  async handle(ctx) {
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const node = sqlite.prepare("SELECT id FROM node WHERE type = 'scenes' ORDER BY created_at, id LIMIT 1").get() as { id: string } | undefined;
    const input = buildDirectorReviewInput(sqlite, node?.id ?? '');
    if (input === null) throw kineError('invalid_request', 'no_scenes: the film has no scenes to review', { at: ctx.now });
    if (node === undefined) throw kineError('invalid_request', 'the film has no scenes node', { at: ctx.now });
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: DIRECTOR_REVIEW_STEP_ID, nodeId: node.id, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    if (result.runId === undefined) throw kineError('internal', 'the review run has no id', { at: ctx.now });
    return { runId: result.runId, review: result.output as DirectorReviewOutput };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
