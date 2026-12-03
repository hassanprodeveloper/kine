// spend.summary (03 §4, DL-17): provider-reported usage totals only; nothing is estimated.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const SpendSummaryPayloadSchema = z.strictObject({
  scope: z.enum(["take", "scene", "project"]),
  id: z.string().min(1),
});
export const SpendSummaryResultSchema = z.strictObject({
  units: z.strictObject({ tokens: z.number().optional(), images: z.number().optional(), seconds: z.number().optional() }),
  /** One row per currency; currencies are never added together. */
  costs: z.array(z.strictObject({ currency: z.string().min(1), amount: z.number() })),
  takesCounted: z.number().int().nonnegative(),
  takesWithoutUsage: z.number().int().nonnegative(),
});

declare module "./map" {
  interface QueryMap {
    "spend.summary": {
      payload: z.input<typeof SpendSummaryPayloadSchema>;
      result: z.output<typeof SpendSummaryResultSchema>;
    };
  }
}

defineQuerySchemas({ "spend.summary": { payload: SpendSummaryPayloadSchema, result: SpendSummaryResultSchema } });
export type SpendSummaryResult = z.output<typeof SpendSummaryResultSchema>;
