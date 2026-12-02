import * as z from "zod";
import { LessonTextSchema } from "../entities";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/** Lesson commands (DL-100). `lesson.setEnabled` with `enabled: false` retires the lesson (by the user). */
const LessonId = z.strictObject({ lessonId: UlidSchema });
export const LessonApprovePayloadSchema = LessonId;
export const LessonDismissPayloadSchema = LessonId;
export const LessonSetEnabledPayloadSchema = z.strictObject({ lessonId: UlidSchema, enabled: z.boolean() });
export const LessonUpdatePayloadSchema = z.strictObject({ lessonId: UlidSchema, text: LessonTextSchema });
/** "Remember this for this film": makes a candidate lesson from one issue. */
export const IssueRememberPayloadSchema = z.strictObject({ issueId: UlidSchema });
export const LessonResultSchema = z.strictObject({ lessonId: z.string() });

declare module "./map" {
  interface CommandMap {
    "lesson.approve": { payload: z.input<typeof LessonApprovePayloadSchema>; result: z.output<typeof LessonResultSchema> };
    "lesson.dismiss": { payload: z.input<typeof LessonDismissPayloadSchema>; result: z.output<typeof LessonResultSchema> };
    "lesson.setEnabled": { payload: z.input<typeof LessonSetEnabledPayloadSchema>; result: z.output<typeof LessonResultSchema> };
    "lesson.update": { payload: z.input<typeof LessonUpdatePayloadSchema>; result: z.output<typeof LessonResultSchema> };
    "issue.remember": { payload: z.input<typeof IssueRememberPayloadSchema>; result: z.output<typeof LessonResultSchema> };
  }
}

defineCommandSchemas({
  "lesson.approve": { payload: LessonApprovePayloadSchema, result: LessonResultSchema },
  "lesson.dismiss": { payload: LessonDismissPayloadSchema, result: LessonResultSchema },
  "lesson.setEnabled": { payload: LessonSetEnabledPayloadSchema, result: LessonResultSchema },
  "lesson.update": { payload: LessonUpdatePayloadSchema, result: LessonResultSchema },
  "issue.remember": { payload: IssueRememberPayloadSchema, result: LessonResultSchema },
});
