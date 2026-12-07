// script.approve (04 §7): locks the project to one version, sets the script node's approval `locked` and creates the
// scenes node first (node-first, idem_key `scenes:<scriptVersionId>`). A repeat for the locked version is a no-op
// answering `existing: true`; any other mutation after approval is `locked`.
import { ScriptApprovePayloadSchema, ScriptApproveResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { ensureNode } from '../../domain/node';
import { SCENES_NODE_POS } from '../../domain/layout';
import { moveStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from './paste';

export const command = defineCommand({
  type: 'script.approve',
  payload: ScriptApprovePayloadSchema,
  result: ScriptApproveResultSchema,
  stream: 'project',
  handle(ctx, { versionId }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const locked = (tx.sqlite.prepare('SELECT script_locked_version_id AS v FROM project').get() as { v: string | null } | undefined)?.v ?? null;
      if (locked !== null && locked !== versionId) throw kineError('locked', 'the script is approved and locked', { at: ctx.now });
      const row = tx.sqlite.prepare('SELECT version, approved_at FROM script_version WHERE id = ?').get(versionId) as { version: number; approved_at: number | null } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown script version ${versionId}`, { at: ctx.now });
      const script = tx.sqlite.prepare("SELECT id FROM node WHERE idem_key = 'script'").get() as { id: string } | undefined;
      if (script === undefined) throw kineError('invalid_request', 'the film has no script node', { at: ctx.now });

      // A repeat for the locked version changes and announces nothing; it only makes sure the scenes node exists.
      const first = locked === null && row.approved_at === null;
      if (first) {
        tx.sqlite.prepare('UPDATE script_version SET approved_at = ? WHERE id = ?').run(ctx.now, versionId);
        tx.sqlite.prepare('UPDATE project SET script_locked_version_id = ?, script_current_version_id = ?, updated_at = ?').run(versionId, versionId, ctx.now);
        tx.sqlite.prepare("UPDATE node SET approval = 'locked', updated_at = ? WHERE id = ?").run(ctx.now, script.id);
        open.events.emit([{ type: 'node.upserted', entityId: script.id, data: { approval: 'locked', updated_at: ctx.now } }], emitCtx);
      }
      if (ctx.projectId !== undefined) {
        moveStage(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, { subjectType: 'project', subjectId: ctx.projectId, stage: 'script', status: 'confirmed', eventReason: 'user' });
      }
      const { nodeId, existing } = ensureNode(
        tx,
        { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) },
        { type: 'scenes', canvas: 'root', refId: null, idemKey: `scenes:${versionId}`, ...SCENES_NODE_POS },
      );
      if (first) {
        open.events.emit([{ type: 'script.approved', entityId: versionId, data: { id: versionId, version: row.version, approved_at: ctx.now } }], emitCtx);
      }
      return { scenesNodeId: nodeId, existing };
    });
  },
});

export const meta = { riskClass: 'lock', requiresApproval: true, reversible: false, spend: 'none' } as const;
