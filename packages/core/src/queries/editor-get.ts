// editor.get (E0-T04, DL-134): the per-film editor project, its revision and the project fps. Read-only.
import { EditorGetPayloadSchema, EditorGetResultSchema } from '@kine/schema';
import { projectFps, readEditorProject } from '../editor/store';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'editor.get',
  payload: EditorGetPayloadSchema,
  result: EditorGetResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return { ...readEditorProject(open.db.sqlite), fps: projectFps(open.db.sqlite) };
  },
});
