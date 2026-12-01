import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/** `shots.generateDrafts` (W21/W22/W25): draft takes for the not-generated, not-waiting cards of a Shots node, in script order. */
export const ShotsGenerateDraftsPayloadSchema = z.strictObject({ shotsNodeId: UlidSchema });
export const ShotsGenerateDraftsResultSchema = z.strictObject({
  submitted: z.array(z.strictObject({ cardId: UlidSchema, takeIds: z.array(UlidSchema) })),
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
