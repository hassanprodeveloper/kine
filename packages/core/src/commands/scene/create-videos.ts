// scene.createVideos (03 §3, 04 §2): node-first. Inserts the scene's `shots:<sceneId>` node on the root canvas (no work
// to prepare, so it starts `ready`, Q-1-93) and links the scene to it; a repeat answers `existing: true` and emits nothing.
import { SceneCreateVideosPayloadSchema, SceneCreateVideosResultSchema } from '@kine/schema';
import { SHOTS_NODE_POS_X, SHOTS_NODE_STEP_Y } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.createVideos',
  payload: SceneCreateVideosPayloadSchema,
  result: SceneCreateVideosResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const scenes = tx.sqlite.prepare('SELECT id FROM scene ORDER BY order_key, id').all() as { id: string }[];
      const index = scenes.findIndex((s) => s.id === sceneId);
      if (index < 0) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      const node = ensureNode(
        tx,
        { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) },
        { type: 'shots', canvas: 'root', refId: sceneId, idemKey: `shots:${sceneId}`, x: SHOTS_NODE_POS_X, y: SHOTS_NODE_STEP_Y * index, state: 'ready' },
      );
      if (!node.existing) {
        tx.sqlite.prepare('UPDATE scene SET shots_node_id = ? WHERE id = ?').run(node.nodeId, sceneId);
        open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: { shots_node_id: node.nodeId } }], emitCtx);
      }
      return { shotsNodeId: node.nodeId, existing: node.existing };
    });
  },
});
