// sheet.promptPreview (03 §4, Q-2-22): the editable default sheet prompt and the model sheet.generate would use.
import { SheetPromptPreviewPayloadSchema, SheetPromptPreviewResultSchema } from '@kine/schema';
import { defaultSheetPrompt, loadLook, resolveSheetModel } from '../commands/sheet/generate';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'sheet.promptPreview',
  payload: SheetPromptPreviewPayloadSchema,
  result: SheetPromptPreviewResultSchema,
  stream: 'project',
  handle(ctx, { lookId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const look = loadLook(sqlite, lookId, ctx.now);
    return { prompt: defaultSheetPrompt(sqlite, look), modelId: resolveSheetModel(ctx, sqlite, undefined).id };
  },
});
