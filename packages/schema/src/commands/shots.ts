import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/** `shots.generateDrafts` (W21/W22/W25): draft takes for the not-generated, not-waiting cards of a Shots node, in script order. */
export const ShotsGenerateDraftsPayloadSchema = z.strictObject({ shotsNodeId: UlidSchema });
export const ShotsGenerateDraftsResultSchema = z.strictObject({
  submitted: z.array(z.strictObject({ cardId: UlidSchema, takeIds: z.array(UlidSchema), deduped: z.literal(true).optional() })),
});

declare module "./map" {
  interface CommandMap {
    "shots.generateDrafts": {
      payload: z.input<typeof ShotsGenerateDraftsPayloadSchema>;
      result: z.output<typeof ShotsGenerateDraftsResultSchema>;
    };
  }
}

defineCommandSchemas({
  "shots.generateDrafts": { payload: ShotsGenerateDraftsPayloadSchema, result: ShotsGenerateDraftsResultSchema },
});

/** `shots.finalizeApproved` (W25, A-8): a final take for every approved card of the Shots node whose selected take is a ready draft. */
export const ShotsFinalizeApprovedPayloadSchema = z.strictObject({ shotsNodeId: UlidSchema });
export const ShotsFinalizeApprovedResultSchema = z.strictObject({
  submitted: z.array(z.strictObject({ cardId: UlidSchema, takeId: UlidSchema })),
});

declare module "./map" {
  interface CommandMap {
    "shots.finalizeApproved": {
      payload: z.input<typeof ShotsFinalizeApprovedPayloadSchema>;
      result: z.output<typeof ShotsFinalizeApprovedResultSchema>;
    };
  }
}

defineCommandSchemas({
  "shots.finalizeApproved": { payload: ShotsFinalizeApprovedPayloadSchema, result: ShotsFinalizeApprovedResultSchema },
});
