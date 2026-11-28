import * as z from "zod";
import { AttemptSnapshotSchema } from "../queries/scene";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Sheet-card section of the root canvas (Q-2-42); scene cards keep loading through `scene.snapshot`. */
    attempts: z.output<typeof AttemptSnapshotSchema>[];
  }
}
defineSnapshotSections({ attempts: z.array(AttemptSnapshotSchema) });
