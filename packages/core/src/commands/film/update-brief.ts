// film.updateBrief (DL-97 (2), plan §6.4): stores the brief; `applyStyle` re-seeds the four style fields
// and freeText from the new style. Scene overrides (DL-15) are untouched. It then writes a new template guide revision (DL-97 (2)).
import { FilmUpdateBriefPayloadSchema, FilmUpdateBriefResultSchema } from '@kine/schema';
import { normalizeStyle } from '../../domain/style';
import { writeGuideIn } from '../../film/guide';
import { templateGuide } from '../../film/guide-template';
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
      const row = tx.sqlite.prepare('SELECT id, name FROM project').get() as { id: string; name: string };
      const data: Record<string, unknown> = { brief };
      if (applyStyle) {
        const style = normalizeStyle(styleSeedFor(brief));
        tx.sqlite.prepare('UPDATE project SET brief_json = ?, style_json = ?, updated_at = ?').run(JSON.stringify(brief), JSON.stringify(style), ctx.now);
        data['style'] = style;
      } else {
        tx.sqlite.prepare('UPDATE project SET brief_json = ?, updated_at = ?').run(JSON.stringify(brief), ctx.now);
      }
      writeGuideIn(tx, open.root, templateGuide(row.name, brief), 'template', ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data }], emitCtx);
      return {};
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
