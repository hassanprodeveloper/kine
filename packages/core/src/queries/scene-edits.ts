// scene.edits (S4-T06, A-34, W18/R2): the exchanges `scene.editWithClaude` stored in `kv` (`scene_edit:<sceneId>:<editId>`),
// oldest first (edit ids are ULIDs). Read-only. Discovered by convention (top-level `queries/*.ts`).
import { SceneEditsPayloadSchema, SceneEditsResultSchema, type SceneEditsResult } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';
import type { SceneEditRecord } from '../commands/scene/edit-with-claude';

export const query = defineQuery({
  type: 'scene.edits',
  payload: SceneEditsPayloadSchema,
  result: SceneEditsResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }): SceneEditsResult {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now });
    const prefix = `scene_edit:${sceneId}:`;
    const rows = open.db.sqlite.prepare('SELECT key, value_json AS v FROM kv WHERE substr(key, 1, ?) = ? ORDER BY key').all(prefix.length, prefix) as { key: string; v: string }[];
    return {
      edits: rows.map((r) => {
        const rec = JSON.parse(r.v) as SceneEditRecord;
        return { editId: r.key.slice(prefix.length), request: rec.request, reply: rec.reply, changed: rec.changed, undone: rec.undoneAt !== null };
      }),
    };
  },
});
