// scene.undoEdit (W18/R2, S4-T05): restores exactly the values a `scene.editWithClaude` exchange replaced (text,
// location, characters and their looks). Refused `locked` once the scene is approved; a second undo of the same edit
// is refused `invalid_request`. Starts nothing.
import { SceneUndoEditPayloadSchema, SceneUndoEditResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { invalidateForScene } from '../../stages/invalidate';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { assertEditable, changedFields, SHOT_AFFECTING, readSnapshot, sceneEditKey, writeSnapshot, type SceneEditRecord } from './edit-with-claude';

export const command = defineCommand({
  type: 'scene.undoEdit',
  payload: SceneUndoEditPayloadSchema,
  result: SceneUndoEditResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, editId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      assertEditable(tx.sqlite, sceneId, ctx.now);
      const key = sceneEditKey(sceneId, editId);
      const row = tx.sqlite.prepare('SELECT value_json AS v FROM kv WHERE key = ?').get(key) as { v: string } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown edit ${editId}`, { at: ctx.now });
      const record = JSON.parse(row.v) as SceneEditRecord;
      if (record.undoneAt !== null) throw kineError('invalid_request', 'this edit was already undone', { at: ctx.now });
      const restored = changedFields(readSnapshot(tx.sqlite, sceneId), record.before);
      writeSnapshot(tx.sqlite, sceneId, record.before);
      tx.sqlite.prepare('UPDATE kv SET value_json = ? WHERE key = ?').run(JSON.stringify({ ...record, undoneAt: ctx.now }), key);
      if (restored.some((f) => SHOT_AFFECTING.has(f)) && ctx.projectId !== undefined) {
        invalidateForScene(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) }, sceneId);
      }
      open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: { slugline: record.before.slugline, summary: record.before.summary, location_subject_id: record.before.locationSubjectId } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { editId, restored };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
