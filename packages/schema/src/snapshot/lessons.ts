import * as z from "zod";
import { LessonSchema } from "../entities";
import { defineSnapshotSections } from "./map";

/** A lesson as `lesson.upserted` patches build it (DL-100 lesson row). */
export type LessonSnapshot = z.output<typeof LessonSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Every lesson of the film, any status, in creation order. */
    lessons: LessonSnapshot[];
  }
}
defineSnapshotSections({ lessons: z.array(LessonSchema) });
