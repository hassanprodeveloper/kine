import * as z from "zod";
import { SequenceRowSchema } from "../entities";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Every sequence in `ord` order (DL-106). */
    sequences?: z.output<typeof SequenceRowSchema>[];
  }
}
// `.optional()`: a snapshot built before V5 (renderer fixtures, cached seeds) has no section and reads as no sequences.
defineSnapshotSections({ sequences: z.array(SequenceRowSchema).optional() });
