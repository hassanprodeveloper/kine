// scene.setBible (V6-T01, 03 §3): writes the scene bible by hand. Allowed on an approved scene (the bible is not the scene text). `scene:bible` → draft;
// `scene.upserted` carries no field (the bible is not in that event's shape; clients refetch `scene.detail`). An existing plan with results (and through it its shots) goes `needs_review`. Starts nothing, spends nothing.
import { SceneSetBiblePayloadSchema, SceneSetBibleResultSchema, type SceneBible } from '@kine/schema';
import { kineError } from '../../errors';
import { invalidateForBible } from '../../stages/invalidate';
import type { HandlerCtx as CommandCtx } from '../define';
import type { OpenProject } from '../../project/service';
import type { ProjectTx } from '../../project/hooks';
import { moveStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

/** Validates the linked subjects and stores the bible inside the caller's transaction (shared by `scene.setBible` and `scene.writeBible`). */
export function storeBible(ctx: CommandCtx, open: OpenProject, tx: ProjectTx, sceneId: string, bible: SceneBible): void {
  const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
  if (tx.sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
  const linked = new Set((tx.sqlite.prepare('SELECT subject_id AS s FROM scene_subject WHERE scene_id = ?').all(sceneId) as { s: string }[]).map((r) => r.s));
  for (const p of bible.present) {
    if (p.subjectId !== null && !linked.has(p.subjectId)) throw kineError('invalid_request', `subject ${p.subjectId} is not linked to the scene`, { at: ctx.now });
  }
  tx.sqlite.prepare('UPDATE scene SET bible_json = ? WHERE id = ?').run(JSON.stringify(bible), sceneId);
  open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: {} }], opts);
  if (ctx.projectId !== undefined) {
    const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void open.events.emit(i, opts) };
    moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sceneId, stage: 'bible', status: 'draft', eventReason: 'user' });
    invalidateForBible(tx.orm, env, sceneId);
  }
}

export const command = defineCommand({
  type: 'scene.setBible',
  payload: SceneSetBiblePayloadSchema,
  result: SceneSetBibleResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, bible }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      storeBible(ctx, open, tx, sceneId, bible);
      return { sceneId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
