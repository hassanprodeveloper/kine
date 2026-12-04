// treatment.update (V5-T02, DL-121): manual full replace of the treatment artifact; source `user`.
import * as z from "zod";
import { TreatmentSchema } from "../treatment";
import { defineCommandSchemas } from "./map";

export const TreatmentUpdatePayloadSchema = z.strictObject({ treatment: TreatmentSchema });
export const TreatmentUpdateResultSchema = z.strictObject({ updatedAt: z.number().int() });

declare module "./map" {
  interface CommandMap {
    "treatment.update": { payload: z.input<typeof TreatmentUpdatePayloadSchema>; result: z.output<typeof TreatmentUpdateResultSchema> };
  }
}

defineCommandSchemas({
  "treatment.update": { payload: TreatmentUpdatePayloadSchema, result: TreatmentUpdateResultSchema },
});
