// film.updateBrief (DL-97 (2), plan §6.4): stores the brief; `applyStyle` re-seeds the four style fields
// and freeText from the new style. Scene overrides (DL-15) are untouched. The guide revision is S18-T03.
import { FilmUpdateBriefPayloadSchema, FilmUpdateBriefResultSchema } from '@kine/schema';
import { normalizeStyle } from '../../domain/style';
import { styleSeedFor } from '../../film/presets';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'film.updateBrief',
  payload: FilmUpdateBriefPayloadSchema,
  result: FilmUpdateBriefResultSchema,
  stream: 'project',
  handle(ctx, { brief, applyStyle }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      const data: Record<string, unknown> = { brief };
      if (applyStyle) {
        const style = normalizeStyle(styleSeedFor(brief));
        tx.sqlite.prepare('UPDATE project SET brief_json = ?, style_json = ?, updated_at = ?').run(JSON.stringify(brief), JSON.stringify(style), ctx.now);
        data['style'] = style;
      } else {
        tx.sqlite.prepare('UPDATE project SET brief_json = ?, updated_at = ?').run(JSON.stringify(brief), ctx.now);
      }
      open.events.emit([{ type: 'project.updated', entityId: row.id, data }], emitCtx);
      return {};
    });
  },
});
