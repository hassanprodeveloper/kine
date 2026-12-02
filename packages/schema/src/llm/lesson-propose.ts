// `lesson.propose` step output (DL-100): one imperative sentence ≤ 25 words, or null when the grouped issues give no lesson.
import * as z from "zod";
import { LessonTextSchema } from "../entities";

export const LessonProposeOutputSchema = z.strictObject({
  /** Set when the proposal merges into an existing lesson (dedupe, DL-100 §3). */
  lessonId: z.string().optional(),
  lesson: LessonTextSchema.nullable(),
});
export type LessonProposeOutput = z.infer<typeof LessonProposeOutputSchema>;
