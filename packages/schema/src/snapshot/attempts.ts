import * as z from "zod";
import { AttemptSnapshotSchema } from "../queries/scene";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Sheet cards of the root canvas (Q-2-42), then the shot cards of every scene (S2-T04d, W22). */
    attempts: z.output<typeof AttemptSnapshotSchema>[];
  }
}
defineSnapshotSections({ attempts: z.array(AttemptSnapshotSchema) });
