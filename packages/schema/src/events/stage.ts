import * as z from "zod";
import { StageSubjectTypeSchema } from "../stage";
import { defineEventSchemas } from "./map";

/** V2-T03 (ST-03, DL-109): a stage record became `needs_review` because an upstream stage or input changed. `entityId` is the stage record. */
export const StageInvalidatedSchema = z.strictObject({
  subject: z.strictObject({ type: StageSubjectTypeSchema, id: z.string() }),
  stage: z.string(),
  because: z.string(),
});

declare module "./map" {
  interface EventMap {
    "stage.invalidated": z.infer<typeof StageInvalidatedSchema>;
  }
}
defineEventSchemas({ "stage.invalidated": StageInvalidatedSchema });
