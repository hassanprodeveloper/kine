// treatment.update (V5-T02, DL-121): manual full replace of the treatment artifact; source `user`.
import * as z from "zod";
import { TreatmentSchema } from "../treatment";
import { defineCommandSchemas } from "./map";

export const TreatmentUpdatePayloadSchema = z.strictObject({ treatment: TreatmentSchema });
export const TreatmentUpdateResultSchema = z.strictObject({ updatedAt: z.number().int() });

/** `treatment.write {}` (V5-T11, DL-121): Claude drafts the treatment; the run id comes back, the treatment is read with `treatment.get`. */
export const TreatmentWritePayloadSchema = z.strictObject({});
export const TreatmentWriteResultSchema = z.strictObject({ runId: z.string() });

declare module "./map" {
  interface CommandMap {
    "treatment.update": { payload: z.input<typeof TreatmentUpdatePayloadSchema>; result: z.output<typeof TreatmentUpdateResultSchema> };
    "treatment.write": { payload: z.input<typeof TreatmentWritePayloadSchema>; result: z.output<typeof TreatmentWriteResultSchema> };
  }
}

defineCommandSchemas({
  "treatment.update": { payload: TreatmentUpdatePayloadSchema, result: TreatmentUpdateResultSchema },
  "treatment.write": { payload: TreatmentWritePayloadSchema, result: TreatmentWriteResultSchema },
});
