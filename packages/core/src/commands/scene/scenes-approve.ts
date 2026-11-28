// scenes.approve (04 §1, §7): approves the scene list, node approval `none -> approved`. Per-scene edits stay allowed
// until a scene's shots node exists. A repeat answers `existing: true` and announces nothing.
import { ScenesApprovePayloadSchema, ScenesApproveResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scenes.approve',
  payload: ScenesApprovePayloadSchema,
  result: ScenesApproveResultSchema,
  stream: 'project',
  handle(ctx, { id }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const node = tx.sqlite.prepare('SELECT type, state, approval FROM node WHERE id = ?').get(id) as
        | { type: string; state: string; approval: string }
        | undefined;
      if (node === undefined || node.type !== 'scenes') throw kineError('invalid_request', `unknown scenes node ${id}`, { at: ctx.now });
      if (node.approval !== 'none') return { id, existing: true };
      if (node.state !== 'ready') throw kineError('invalid_request', `the scenes node is ${node.state}: only a ready list can be approved`, { at: ctx.now });
      tx.sqlite.prepare("UPDATE node SET approval = 'approved', updated_at = ? WHERE id = ?").run(ctx.now, id);
      open.events.emit([{ type: 'node.upserted', entityId: id, data: { approval: 'approved', updated_at: ctx.now } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { id, existing: false };
    });
  },
});
