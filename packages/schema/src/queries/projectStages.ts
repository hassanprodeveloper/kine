// project.stages (V2-T05, ST-05, 03 §"Operation metadata and readiness"): each workflow stage with its status and counts.
import * as z from "zod";
import { StageStatusSchema } from "../stage";
import { defineQuerySchemas } from "./map";

export const ProjectStagesPayloadSchema = z.strictObject({});
export const ProjectStageItemSchema = z.strictObject({
  stage: z.string(),
  scope: z.enum(["project", "scene", "shot"]),
  /** `not_started` while the stage has no record yet; otherwise the most urgent record status. */
  status: z.union([StageStatusSchema, z.literal("not_started")]),
  total: z.number().int().min(0),
  counts: z.partialRecord(StageStatusSchema, z.number().int().min(0)),
});
export const ProjectStagesResultSchema = z.strictObject({ stages: z.array(ProjectStageItemSchema) });

declare module "./map" {
  interface QueryMap {
    "project.stages": { payload: z.input<typeof ProjectStagesPayloadSchema>; result: z.output<typeof ProjectStagesResultSchema> };
  }
}

defineQuerySchemas({
  "project.stages": { payload: ProjectStagesPayloadSchema, result: ProjectStagesResultSchema },
});
