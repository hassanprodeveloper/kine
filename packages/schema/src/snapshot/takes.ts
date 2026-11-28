import * as z from "zod";
import { TakeSnapshotSchema } from "../queries/scene";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Sheet-card section of the root canvas (Q-2-42); scene cards keep loading through `scene.snapshot`. */
    takes: z.output<typeof TakeSnapshotSchema>[];
  }
}
defineSnapshotSections({ takes: z.array(TakeSnapshotSchema) });
