// await.stage (V2-T08, ST-08, 03 §"Operation metadata and readiness"): wait for a stage to settle, bounded, no client polling.
import * as z from "zod";
import { StageStatusSchema, StageSubjectTypeSchema } from "../stage";
import { defineQuerySchemas } from "./map";

export const AWAIT_STAGE_MAX_MS = 60_000;

export const AwaitStagePayloadSchema = z.strictObject({
  subject: z.strictObject({ type: StageSubjectTypeSchema, id: z.string().min(1) }),
  stage: z.string().min(1),
  /** Upper bound of the wait; the query answers `timeout` when it passes. */
  timeoutMs: z.number().int().min(1).max(AWAIT_STAGE_MAX_MS),
  /** Statuses that end the wait. Default: any status other than `generating` or `not_started`. */
  until: z.array(StageStatusSchema).min(1).optional(),
});
export const AwaitStageResultSchema = z.strictObject({
  status: z.union([StageStatusSchema, z.literal("not_started"), z.literal("timeout")]),
});

declare module "./map" {
  interface QueryMap {
    "await.stage": { payload: z.input<typeof AwaitStagePayloadSchema>; result: z.output<typeof AwaitStageResultSchema> };
  }
}

defineQuerySchemas({
  "await.stage": { payload: AwaitStagePayloadSchema, result: AwaitStageResultSchema },
});
