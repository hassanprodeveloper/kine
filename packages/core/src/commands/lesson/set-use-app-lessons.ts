// lesson.setUseAppLessons (PL-51): this film's opt-in to app-wide model lessons, `settings_json.lessons.useAppLessons` (default off).
import { LessonSetUseAppLessonsPayloadSchema, LessonSetUseAppLessonsResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'lesson.setUseAppLessons',
  payload: LessonSetUseAppLessonsPayloadSchema,
  result: LessonSetUseAppLessonsResultSchema,
  stream: 'project',
  handle(ctx, { enabled }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id, settings_json AS s FROM project').get() as { id: string; s: string };
      const prev = JSON.parse(row.s) as Record<string, unknown>;
      const settings = { ...prev, lessons: { ...((prev['lessons'] as object | undefined) ?? {}), useAppLessons: enabled } };
      tx.sqlite.prepare('UPDATE project SET settings_json = ?, updated_at = ?').run(JSON.stringify(settings), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { settings } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return {};
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
