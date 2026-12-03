import * as z from "zod";
import { TakeSnapshotSchema } from "../queries/scene";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Sheet cards of the root canvas (Q-2-42), then the shot cards of every scene (S2-T04d, W22). */
    takes: z.output<typeof TakeSnapshotSchema>[];
  }
}
defineSnapshotSections({ takes: z.array(TakeSnapshotSchema) });
