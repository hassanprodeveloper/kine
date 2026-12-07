// scene.writePlan (V6-T02): one `scene.plan` run with this scene's context only (slugline, summary, text, its bible, the effective profile's
// `shotRules`), then the same store as `scene.setPlan`. Refused `no_bible:` before any run when the scene has no bible. A failed run stores nothing.
import { parsePreferencesJson, SceneWritePlanPayloadSchema, SceneWritePlanResultSchema, type ScenePlanInput, type ScenePlanOutput } from '@kine/schema';
import { effectiveProfile } from '../../director/profiles';
import { KineErrorException, kineError } from '../../errors';
import { SCENE_PLAN_STEP_ID } from '../../llm/steps/scene-plan';
import { readBible } from '../../scene/bible';
import { writePlan } from '../../scene/plan';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.writePlan',
  payload: SceneWritePlanPayloadSchema,
  result: SceneWritePlanResultSchema,
  stream: 'project',
  async handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    const scene = sqlite.prepare('SELECT slugline, summary, text FROM scene WHERE id = ?').get(sceneId) as { slugline: string | null; summary: string | null; text: string | null } | undefined;
    if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
    const bible = readBible(sqlite, sceneId);
    if (bible === null) throw kineError('invalid_request', 'no_bible: write the scene bible first', { at: ctx.now });
    if (ctx.projectId === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const node = sqlite.prepare("SELECT id FROM node WHERE type = 'scenes' ORDER BY created_at, id LIMIT 1").get() as { id: string } | undefined;
    if (node === undefined) throw kineError('invalid_request', 'the film has no scenes node', { at: ctx.now });
    const proj = sqlite.prepare('SELECT video_type AS v, preferences_json AS p FROM project').get() as { v: string; p: string } | undefined;
    const profile = effectiveProfile(proj?.v ?? 'custom', parsePreferencesJson(proj?.p ?? null).profileOverrides);
    const input: ScenePlanInput = { nodeId: node.id, sceneId, slugline: scene.slugline, summary: scene.summary, text: scene.text, bible, shotRules: profile.shotRules };
    const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const result = await ctx.engine.get('llmRunner').runStep({ project: open, ...opts }, { stepId: SCENE_PLAN_STEP_ID, nodeId: node.id, skillsTargetId: sceneId, input });
    if (!result.ok) throw new KineErrorException(result.error);
    const { plan } = result.output as ScenePlanOutput;
    const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void open.events.emit(i, opts) };
    open.tx((tx) => writePlan(tx, env, sceneId, plan));
    return { sceneId, plan };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
