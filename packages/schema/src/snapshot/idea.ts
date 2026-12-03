import * as z from "zod";
import { IdeaRowSchema } from "../entities";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** The film's idea rows (at most one per Idea node), in creation order. */
    ideas: z.output<typeof IdeaRowSchema>[];
  }
}
defineSnapshotSections({ ideas: z.array(IdeaRowSchema) });
