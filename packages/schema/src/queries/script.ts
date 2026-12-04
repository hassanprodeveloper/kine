import * as z from "zod";
import { SCRIPT_SOURCES } from "../entities";
import { UlidSchema } from "../ids";
import { ScriptReviewOutputSchema } from "../script-review";
import { defineQuerySchemas } from "./map";

// `script.versions {}` (03 §4, Q-1-99): every script_version row; text from `script/vNNN.md` only for the latest, approved and requested version.
/** `versionId` asks for that version's text too (older versions come back without text). */
export const ScriptVersionsPayloadSchema = z.strictObject({ versionId: UlidSchema.optional() });
export const ScriptVersionEntrySchema = z.strictObject({
  id: UlidSchema,
  version: z.number().int().positive(),
  source: z.enum(SCRIPT_SOURCES),
  sha256: z.string(),
  createdAt: z.number(),
  approvedAt: z.number().nullable(),
  /** Only for the latest, the approved and the requested version (Q-1-102): one result stays under the 4 MB cap. */
  text: z.string().optional(),
});
export const ScriptVersionsResultSchema = z.array(ScriptVersionEntrySchema);
export type ScriptVersionEntry = z.output<typeof ScriptVersionEntrySchema>;

/** `script.lastReview {}` (V5-T05, DL-121): the newest succeeded `script.review` run, or null. */
export const ScriptLastReviewPayloadSchema = z.strictObject({});
export const ScriptLastReviewResultSchema = z.strictObject({ runId: z.string(), review: ScriptReviewOutputSchema, finishedAt: z.number().int() }).nullable();

declare module "./map" {
  interface QueryMap {
    "script.versions": {
      payload: z.input<typeof ScriptVersionsPayloadSchema>;
      result: z.output<typeof ScriptVersionsResultSchema>;
    };
    "script.lastReview": { payload: z.input<typeof ScriptLastReviewPayloadSchema>; result: z.output<typeof ScriptLastReviewResultSchema> };
  }
}

defineQuerySchemas({
  "script.versions": { payload: ScriptVersionsPayloadSchema, result: ScriptVersionsResultSchema },
  "script.lastReview": { payload: ScriptLastReviewPayloadSchema, result: ScriptLastReviewResultSchema },
});
