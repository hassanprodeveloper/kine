// lesson.setEnabled (DL-100 (2)): enabled=false retires an approved lesson; enabled=true brings a retired one back.
import { LessonResultSchema, LessonSetEnabledPayloadSchema } from '@kine/schema';
import { defineCommand, transitionLesson } from './transition';

export const command = defineCommand({
  type: 'lesson.setEnabled',
  payload: LessonSetEnabledPayloadSchema,
  result: LessonResultSchema,
  stream: 'project',
  handle: (ctx, { lessonId, enabled }) =>
    enabled ? transitionLesson(ctx, lessonId, ['retired'], 'approved') : transitionLesson(ctx, lessonId, ['approved'], 'retired'),
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
