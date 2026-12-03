// lesson.dismiss (DL-100 (2)): proposed -> dismissed.
import { LessonDismissPayloadSchema, LessonResultSchema } from '@kine/schema';
import { defineCommand, transitionLesson } from './transition';

export const command = defineCommand({
  type: 'lesson.dismiss',
  payload: LessonDismissPayloadSchema,
  result: LessonResultSchema,
  stream: 'project',
  handle: (ctx, { lessonId }) => transitionLesson(ctx, lessonId, ['proposed'], 'dismissed'),
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
