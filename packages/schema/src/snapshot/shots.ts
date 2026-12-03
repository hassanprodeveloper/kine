import * as z from "zod";
import { ShotSnapshotSchema } from "../queries/scene";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Every shot of the project (S2-T04d, W22), in the `ShotSnapshotSchema` row shape; the Shots node strip reads it. */
    shots: z.output<typeof ShotSnapshotSchema>[];
  }
}
defineSnapshotSections({ shots: z.array(ShotSnapshotSchema) });
