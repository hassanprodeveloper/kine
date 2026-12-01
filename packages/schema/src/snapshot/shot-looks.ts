import * as z from "zod";
import { defineSnapshotSections } from "./map";

/** A `shot_look` row (S4-T07): the look a shot uses for a subject. `id` is `<shot_id>:<subject_id>` (the store keys rows by `id`). */
export const ShotLookSnapshotSchema = z.strictObject({
  id: z.string(),
  shot_id: z.string(),
  subject_id: z.string(),
  look_id: z.string(),
});
export type ShotLookSnapshot = z.output<typeof ShotLookSnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    /** `shot_look` rows of shots and subjects that are not soft-deleted. */
    shotLooks: ShotLookSnapshot[];
  }
}
defineSnapshotSections({ shotLooks: z.array(ShotLookSnapshotSchema) });
