import * as z from "zod";
import { StageEventReasonSchema, StageStatusSchema, StageSubjectTypeSchema } from "../stage";
import { defineEventSchemas } from "./map";

/** DL-107 (3), 02 §stage_record: a stage record was written or moved. `entityId` is the stage record id; `previousStatus` is null for a new row. */
export const StageUpdatedSchema = z.strictObject({
  projectId: z.string(),
  stage: z.string(),
  subjectId: z.string(),
  status: StageStatusSchema,
  previousStatus: StageStatusSchema.nullable(),
  reason: StageEventReasonSchema.optional(),
});

/** Retired (V2-T12): nothing emits it; registered so stored logs still parse. */
export const StageInvalidatedSchema = z.strictObject({
  subject: z.strictObject({ type: StageSubjectTypeSchema, id: z.string() }),
  stage: z.string(),
  because: z.string(),
});

declare module "./map" {
  interface EventMap {
    "stage.updated": z.infer<typeof StageUpdatedSchema>;
    "stage.invalidated": z.infer<typeof StageInvalidatedSchema>;
  }
}
defineEventSchemas({ "stage.updated": StageUpdatedSchema, "stage.invalidated": StageInvalidatedSchema });
