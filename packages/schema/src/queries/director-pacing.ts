// director.pacing (V12-T04): advisory subtitle, title and reading-time checks plus the timeline's cue findings. Read-only.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const DirectorPacingPayloadSchema = z.strictObject({ sceneId: z.string().min(1).optional() });
export const DirectorPacingResultSchema = z.strictObject({
  findings: z.array(
    z.strictObject({
      code: z.enum(["subtitle_hold", "reading_time", "title_hold", "cue_off_cut", "cue_orphan"]),
      sceneId: z.string().nullable(),
      shotId: z.string().nullable(),
      cutOrd: z.number().int().nullable(),
      atSec: z.number().nullable(),
      message: z.string(),
    }),
  ),
});

declare module "./map" {
  interface QueryMap {
    "director.pacing": { payload: z.input<typeof DirectorPacingPayloadSchema>; result: z.output<typeof DirectorPacingResultSchema> };
  }
}

defineQuerySchemas({
  "director.pacing": { payload: DirectorPacingPayloadSchema, result: DirectorPacingResultSchema },
});
