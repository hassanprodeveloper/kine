import * as z from "zod";
import { LESSON_SCOPE_KINDS, LESSON_STATUSES } from "../entities";
import { IssueCategorySchema } from "../issue";
import { defineQuerySchemas } from "./map";

/** `lessons.list {status?}` (DL-100): this film's lessons. */
export const LessonsListPayloadSchema = z.strictObject({ status: z.enum(LESSON_STATUSES).optional() });
export const LessonItemSchema = z.strictObject({
  id: z.string(),
  text: z.string(),
  status: z.enum(LESSON_STATUSES),
  category: IssueCategorySchema,
  scopeKind: z.enum(LESSON_SCOPE_KINDS),
  scopeId: z.string().nullable(),
  modelId: z.string().nullable(),
  cardKind: z.string().nullable(),
  evidenceCount: z.number().int().min(0),
  appliedCount: z.number().int().min(0),
  regressCount: z.number().int().min(0),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  lastAppliedAt: z.number().int().nullable(),
  /** Distinct takes whose issues taught this lesson, oldest first (V9-T07). Optional so existing renderer fixtures stay valid; the query always sets it. */
  evidenceTakeIds: z.array(z.string()).optional(),
});
export const LessonsListResultSchema = z.strictObject({ lessons: z.array(LessonItemSchema), useAppLessons: z.boolean().default(false) });

declare module "./map" {
  interface QueryMap {
    "lessons.list": { payload: z.input<typeof LessonsListPayloadSchema>; result: z.output<typeof LessonsListResultSchema> };
  }
}

defineQuerySchemas({
  "lessons.list": { payload: LessonsListPayloadSchema, result: LessonsListResultSchema },
});
