// treatment.get (V5-T02, DL-121): the stored treatment, or null. Read-only.
import * as z from "zod";
import { TreatmentSchema } from "../treatment";
import { defineQuerySchemas } from "./map";

export const TreatmentGetPayloadSchema = z.strictObject({});
export const TreatmentGetResultSchema = z.strictObject({ treatment: TreatmentSchema, source: z.enum(["llm", "user"]), updatedAt: z.number().int() }).nullable();

declare module "./map" {
  interface QueryMap {
    "treatment.get": { payload: z.input<typeof TreatmentGetPayloadSchema>; result: z.output<typeof TreatmentGetResultSchema> };
  }
}

defineQuerySchemas({
  "treatment.get": { payload: TreatmentGetPayloadSchema, result: TreatmentGetResultSchema },
});
