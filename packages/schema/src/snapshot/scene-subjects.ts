import * as z from "zod";
import { defineSnapshotSections } from "./map";

/** One `scene_subject` row whose subject is live (DL-70). */
export const SceneSubjectSnapshotSchema = z.strictObject({ sceneId: z.string(), subjectId: z.string() });
export type SceneSubjectSnapshot = z.output<typeof SceneSubjectSnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    sceneSubjects: SceneSubjectSnapshot[];
  }
}
defineSnapshotSections({ sceneSubjects: z.array(SceneSubjectSnapshotSchema) });
