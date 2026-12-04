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

// treatment.differ (V5-T06, DL-121): advisory comparison with other films' treatments or a given example. Read-only.
export const TreatmentDifferPayloadSchema = z.strictObject({ example: TreatmentSchema.optional() });
export const TreatmentDifferFindingSchema = z.strictObject({
  code: z.enum(["copied_structure", "similar_logline"]),
  against: z.discriminatedUnion("kind", [z.strictObject({ kind: z.literal("film"), projectId: z.string(), name: z.string() }), z.strictObject({ kind: z.literal("example") })]),
  score: z.number().min(0).max(1),
  message: z.string(),
});
export const TreatmentDifferResultSchema = z.strictObject({ compared: z.number().int().min(0), findings: z.array(TreatmentDifferFindingSchema) });

declare module "./map" {
  interface QueryMap {
    "treatment.differ": { payload: z.input<typeof TreatmentDifferPayloadSchema>; result: z.output<typeof TreatmentDifferResultSchema> };
  }
}

defineQuerySchemas({
  "treatment.differ": { payload: TreatmentDifferPayloadSchema, result: TreatmentDifferResultSchema },
});
