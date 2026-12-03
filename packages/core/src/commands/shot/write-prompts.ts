// shot.writePrompts (03 §3, 08 §7, V13-T02): Claude fills the ShotSpec of every shot of one scene. The run is recorded on the
// scene's Shots node; the specs are written with its `ready` (no partial write when the backend is unavailable).
import { ShotWritePromptsPayloadSchema, ShotWritePromptsResultSchema } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { SHOT_WRITE_PROMPTS_STEP_ID, type ShotWritePromptsInput } from '../../llm/steps/shot-write-prompts';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'shot.writePrompts',
  payload: ShotWritePromptsPayloadSchema,
  result: ShotWritePromptsResultSchema,
  stream: 'project',
  async handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const scene = sqlite.prepare('SELECT slugline, summary FROM scene WHERE id = ?').get(sceneId) as { slugline: string | null; summary: string | null } | undefined;
    if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
    const node = sqlite.prepare('SELECT id FROM node WHERE idem_key = ?').get(`shots:${sceneId}`) as { id: string } | undefined;
    if (node === undefined) throw kineError('invalid_request', `scene ${sceneId} has no Shots node`, { at: ctx.now });
    const rows = sqlite.prepare('SELECT id, duration_sec AS d, prompt_override AS p FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(sceneId) as { id: string; d: number; p: string | null }[];
    if (rows.length === 0) throw kineError('invalid_request', `scene ${sceneId} has no shots`, { at: ctx.now });
    const subjects = sqlite.prepare("SELECT id, name FROM subject WHERE kind = 'character' AND deleted_at IS NULL ORDER BY id").all() as { id: string; name: string }[];
    const input: ShotWritePromptsInput = {
      sceneId,
      nodeId: node.id,
      slugline: scene.slugline,
      summary: scene.summary,
      subjects,
      shots: rows.map((r, i) => ({ shotId: r.id, order: i + 1, durationSec: r.d, prompt: r.p ?? '' })),
    };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SHOT_WRITE_PROMPTS_STEP_ID, nodeId: node.id, skillsTargetId: sceneId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    return { shotIds: rows.map((r) => r.id) };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
