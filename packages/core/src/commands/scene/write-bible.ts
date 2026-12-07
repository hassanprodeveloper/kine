// scene.writeBible (V6-T11, SB-02): one `scene.bible` run with this scene's context only (slugline, summary, text, its subjects, the
// previous scene's bible by order_key), then the same store as `scene.setBible` (stage `draft`, invalidation, events). The run is logged
// by the runner. A failed run stores nothing. Allowed on an approved scene, as `scene.setBible` is.
import { SceneBibleSchema, SceneWriteBiblePayloadSchema, SceneWriteBibleResultSchema, type SceneBibleInput, type SceneBibleOutput } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { SCENE_BIBLE_STEP_ID } from '../../llm/steps/scene-bible';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { storeBible } from './set-bible';

export const command = defineCommand({
  type: 'scene.writeBible',
  payload: SceneWriteBiblePayloadSchema,
  result: SceneWriteBibleResultSchema,
  stream: 'project',
  async handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    const sqlite = open.db.sqlite;
    const scene = sqlite.prepare('SELECT slugline, summary, text, order_key AS k FROM scene WHERE id = ?').get(sceneId) as
      | { slugline: string | null; summary: string | null; text: string | null; k: string }
      | undefined;
    if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const node = sqlite.prepare("SELECT id FROM node WHERE type = 'scenes' ORDER BY created_at, id LIMIT 1").get() as { id: string } | undefined;
    if (node === undefined) throw kineError('invalid_request', 'the film has no scenes node', { at: ctx.now });
    // Subject description = the description of its first look (the subject row has none).
    const subjects = (
      sqlite
        .prepare(
          `SELECT s.id AS subjectId, s.name, s.kind,
                  COALESCE((SELECT l.description FROM look l WHERE l.subject_id = s.id ORDER BY l.id LIMIT 1), '') AS description
           FROM scene_subject ss JOIN subject s ON s.id = ss.subject_id
           WHERE ss.scene_id = ? AND s.deleted_at IS NULL ORDER BY s.id`,
        )
        .all(sceneId) as SceneBibleInput['subjects']
    ).map((s) => ({ ...s }));
    const prev = sqlite.prepare('SELECT bible_json AS j FROM scene WHERE order_key < ? ORDER BY order_key DESC LIMIT 1').get(scene.k) as { j: string | null } | undefined;
    const previousBible = prev?.j == null ? null : SceneBibleSchema.parse(JSON.parse(prev.j));
    const input: SceneBibleInput = { nodeId: node.id, sceneId, slugline: scene.slugline, summary: scene.summary, text: scene.text, subjects, previousBible };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SCENE_BIBLE_STEP_ID, nodeId: node.id, skillsTargetId: sceneId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const { bible } = result.output as SceneBibleOutput;
    open.tx((tx) => storeBible(ctx, open, tx, sceneId, bible));
    return { sceneId, bible };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
