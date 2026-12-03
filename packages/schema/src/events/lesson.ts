import * as z from "zod";
import { LessonSchema } from "../entities";
import { defineEventSchemas } from "./map";

/** `lesson.upserted` (DL-100, V13-T04): lesson row fields, changed only; `status` is `proposed`, `approved`, `dismissed` or `retired`. */
export const LessonUpsertedSchema = LessonSchema.omit({ id: true }).partial();

declare module "./map" {
  interface EventMap {
    "lesson.upserted": z.infer<typeof LessonUpsertedSchema>;
  }
}
defineEventSchemas({ "lesson.upserted": LessonUpsertedSchema });
