// director.lastReview (V12-T05): the newest succeeded director review, or null. Read-only.
import * as z from "zod";
import { DirectorReviewOutputSchema } from "../director-review";
import { defineQuerySchemas } from "./map";

export const DirectorLastReviewPayloadSchema = z.strictObject({});
export const DirectorLastReviewResultSchema = z.strictObject({ runId: z.string(), review: DirectorReviewOutputSchema, finishedAt: z.number().int() }).nullable();

declare module "./map" {
  interface QueryMap {
    "director.lastReview": { payload: z.input<typeof DirectorLastReviewPayloadSchema>; result: z.output<typeof DirectorLastReviewResultSchema> };
  }
}

defineQuerySchemas({
  "director.lastReview": { payload: DirectorLastReviewPayloadSchema, result: DirectorLastReviewResultSchema },
});
