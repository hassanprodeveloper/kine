// director.review {} (V12-T05): one Claude pass over the film; returns the fix list, changes nothing.
import * as z from "zod";
import { DirectorReviewOutputSchema } from "../director-review";
import { defineCommandSchemas } from "./map";

export const DirectorReviewPayloadSchema = z.strictObject({});
export const DirectorReviewResultSchema = z.strictObject({ runId: z.string(), review: DirectorReviewOutputSchema });

declare module "./map" {
  interface CommandMap {
    "director.review": { payload: z.input<typeof DirectorReviewPayloadSchema>; result: z.output<typeof DirectorReviewResultSchema> };
  }
}

defineCommandSchemas({
  "director.review": { payload: DirectorReviewPayloadSchema, result: DirectorReviewResultSchema },
});
