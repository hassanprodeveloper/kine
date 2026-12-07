// scene.generateVideos (03 §3, 04 §2, W20/R6): node-first. Refuses a scene that is not approved (`not_approved`, carried by
// `preflight_failed`: no cost, nothing written). Inserts the scene's `shots:<sceneId>` node on the root canvas in
// `preparing` (S2-T13) and links the scene to it, then starts the `shots` starter (`scene.splitShots`) after the
// transaction, like `node.retry` does. A repeat answers `created: false`, emits nothing and starts nothing. It submits
// nothing to a provider (C13).
import { SceneGenerateVideosPayloadSchema, SceneGenerateVideosResultSchema } from '@kine/schema';
import { ensurePipelineEndNodes } from '../../domain/film';
import { shotsNodePos } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { resolveVideoModelOrNull } from '../../domain/video-model';
import { kineError } from '../../errors';
import { readPlanStage } from '../../scene/plan';
import { starter } from '../../node-work/shots';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.generateVideos',
  payload: SceneGenerateVideosPayloadSchema,
  result: SceneGenerateVideosResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    const result = open.tx((tx) => {
      const scenes = tx.sqlite.prepare('SELECT id, approved_at AS a FROM scene ORDER BY order_key, id').all() as { id: string; a: number | null }[];
      const index = scenes.findIndex((s) => s.id === sceneId);
      if (index < 0) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      if (scenes[index]!.a === null) throw kineError('preflight_failed', 'not_approved: approve the scene before generating videos', { at: ctx.now });
      const plan = readPlanStage(tx.sqlite, sceneId);
      if (plan !== null && plan !== 'confirmed' && plan !== 'skipped') throw kineError('invalid_request', "plan_unconfirmed: confirm this scene's plan first", { at: ctx.now });
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      const node = ensureNode(
        tx,
        { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) },
        { type: 'shots', canvas: 'root', refId: sceneId, idemKey: `shots:${sceneId}`, ...shotsNodePos(index), state: 'preparing' },
      );
      // A repeat call also ensures them (A-10, m6): a project whose Shots nodes predate Film and Video editor gets both here.
      ensurePipelineEndNodes(tx, { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) });
      if (!node.existing) {
        tx.sqlite.prepare('UPDATE scene SET shots_node_id = ? WHERE id = ?').run(node.nodeId, sceneId);
        open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: { shots_node_id: node.nodeId } }], emitCtx);
      }
      return { shotsNodeId: node.nodeId, created: !node.existing };
    });
    // Engines without the LLM runner (headless command tests) leave the node `preparing`: nothing can run the split there.
    if (result.created && ctx.engine.has('llmRunner')) {
      const work = starter.prepare({
        project: open,
        runner: ctx.engine.get('llmRunner'),
        node: { id: result.shotsNodeId, type: 'shots', idemKey: `shots:${sceneId}` },
        models: () => resolveVideoModelOrNull(ctx.engine, open.db.sqlite),
        now: () => ctx.engine.now(),
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      // The run is not awaited: the runner records every outcome on the run row and the node.
      void work().catch(() => undefined);
    }
    return result;
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
