import * as z from "zod";
import { IssueSchema } from "../issue";
import { UlidSchema } from "../ids";
import { defineQuerySchemas } from "./map";

/** `take.issues {takeId}` (03, DL-99): the issues reported or found on one take. */
export const TakeIssuesPayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeIssuesResultSchema = z.strictObject({ issues: z.array(IssueSchema) });

/** `take.reviseEstimate {fromTakeId}` (DL-99, DL-17 usage): cost of a revise, same model and params as the source take. */
export const TakeReviseEstimatePayloadSchema = z.strictObject({ fromTakeId: UlidSchema });
export const TakeReviseEstimateResultSchema = z.strictObject({
  credits: z.number().nonnegative(),
  usd: z.number().nonnegative().optional(),
  modelId: z.string(),
});

declare module "./map" {
  interface QueryMap {
    "take.issues": { payload: z.input<typeof TakeIssuesPayloadSchema>; result: z.output<typeof TakeIssuesResultSchema> };
    "take.reviseEstimate": {
      payload: z.input<typeof TakeReviseEstimatePayloadSchema>;
      result: z.output<typeof TakeReviseEstimateResultSchema>;
    };
  }
}

defineQuerySchemas({
  "take.issues": { payload: TakeIssuesPayloadSchema, result: TakeIssuesResultSchema },
  "take.reviseEstimate": { payload: TakeReviseEstimatePayloadSchema, result: TakeReviseEstimateResultSchema },
});
