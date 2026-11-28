import * as z from "zod";
import { defineSnapshotSections } from "./map";

/** Shot cards of every Shots node (W22): `{[shotsNodeId]: cardId[]}` in shot `order_key` order. */
export const ShotsCardsSnapshotSchema = z.record(z.string(), z.array(z.string()));
export type ShotsCardsSnapshot = z.output<typeof ShotsCardsSnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Every scene with a Shots node has an entry (possibly empty); a scene without one has none (S2-T04a). */
    shotsCards: ShotsCardsSnapshot;
  }
}
defineSnapshotSections({ shotsCards: ShotsCardsSnapshotSchema });
