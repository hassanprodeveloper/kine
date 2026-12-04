// scene.writeSoundPlan (V12-T09): one `sound.plan` run with this scene's context only (slugline, summary, bible, its shots and cuts, the
// effective profile's sound rules, the previous scene's music state by order_key), then the same store as `scene.setSoundPlan`.
// A failed run stores nothing; a scene with no shots is refused before any run.
import { parsePreferencesJson, SceneBibleSchema, SceneWriteSoundPlanPayloadSchema, SceneWriteSoundPlanResultSchema, type SoundPlanInput, type SoundPlanOutput } from '@kine/schema';
import { effectiveProfile } from '../../director/profiles';
import { readCuts } from '../../domain/shot-cuts';
import { KineErrorException, kineError } from '../../errors';
import { SOUND_PLAN_STEP_ID } from '../../llm/steps/sound-plan';
import { sceneConstantsBlock } from '../../scene/bible';
import { readSoundPlan, writeSoundPlan } from '../../scene/sound-plan';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.writeSoundPlan',
  payload: SceneWriteSoundPlanPayloadSchema,
  result: SceneWriteSoundPlanResultSchema,
  stream: 'project',
  async handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    const scene = sqlite.prepare('SELECT slugline, summary, bible_json AS b, order_key AS k FROM scene WHERE id = ?').get(sceneId) as
      | { slugline: string | null; summary: string | null; b: string | null; k: string }
      | undefined;
    if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
    const shotIds = (sqlite.prepare('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(sceneId) as { id: string }[]).map((r) => r.id);
    if (shotIds.length === 0) throw kineError('invalid_request', `no_shots: scene ${sceneId} has no shots`, { at: ctx.now });
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const node = sqlite.prepare("SELECT id FROM node WHERE type = 'scenes' ORDER BY created_at, id LIMIT 1").get() as { id: string } | undefined;
    if (node === undefined) throw kineError('invalid_request', 'the film has no scenes node', { at: ctx.now });
    const proj = sqlite.prepare('SELECT video_type AS v, preferences_json AS p FROM project').get() as { v: string; p: string | null } | undefined;
    const profile = effectiveProfile(proj?.v ?? 'custom', parsePreferencesJson(proj?.p ?? null).profileOverrides);
    const prev = sqlite.prepare('SELECT id FROM scene WHERE order_key < ? ORDER BY order_key DESC LIMIT 1').get(scene.k) as { id: string } | undefined;
    const input: SoundPlanInput = {
      nodeId: node.id,
      sceneId,
      slugline: scene.slugline,
      summary: scene.summary,
      bible: scene.b === null ? null : sceneConstantsBlock(SceneBibleSchema.parse(JSON.parse(scene.b))),
      shots: shotIds.map((shotId) => ({
        shotId,
        cuts: (readCuts(sqlite, shotId) ?? []).map((c) => ({ ord: c.ord, startSec: c.startSec, endSec: c.endSec, action: c.action, dialogue: c.dialogue })),
      })),
      soundRules: [...profile.soundRules],
      previousMusicState: prev === undefined ? null : (readSoundPlan(sqlite, prev.id)?.music.state ?? null),
    };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SOUND_PLAN_STEP_ID, nodeId: node.id, skillsTargetId: sceneId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const { plan } = result.output as SoundPlanOutput;
    open.tx((tx) => {
      writeSoundPlan(tx, sceneId, plan);
      open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: {} }], { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id });
    });
    return { sceneId, plan };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
