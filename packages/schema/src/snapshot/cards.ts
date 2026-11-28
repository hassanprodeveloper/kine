import * as z from "zod";
import { CardSnapshotSchema } from "../queries/scene";
import { defineSnapshotSections } from "./map";

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Sheet-card section of the root canvas (Q-2-42); scene cards keep loading through `scene.snapshot`. */
    cards: z.output<typeof CardSnapshotSchema>[];
  }
}
defineSnapshotSections({ cards: z.array(CardSnapshotSchema) });
