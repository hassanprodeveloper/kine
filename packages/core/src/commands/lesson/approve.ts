// lesson.approve (DL-100 (2)): proposed -> approved; from then on the lesson is injected into prompts.
import { LessonApprovePayloadSchema, LessonResultSchema } from '@kine/schema';
import { defineCommand, transitionLesson } from './transition';

export const command = defineCommand({
  type: 'lesson.approve',
  payload: LessonApprovePayloadSchema,
  result: LessonResultSchema,
  stream: 'project',
  handle: (ctx, { lessonId }) => transitionLesson(ctx, lessonId, ['proposed'], 'approved'),
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
