// director.story (V5-T03, DL-121): advisory story findings over the stored treatment. Read-only.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const DirectorStoryPayloadSchema = z.strictObject({});
export const DirectorStoryResultSchema = z.strictObject({
  findings: z.array(z.strictObject({ code: z.enum(["no_hook", "turn_count", "ending_unanswered", "focus_split"]), message: z.string() })),
});

declare module "./map" {
  interface QueryMap {
    "director.story": { payload: z.input<typeof DirectorStoryPayloadSchema>; result: z.output<typeof DirectorStoryResultSchema> };
  }
}

defineQuerySchemas({
  "director.story": { payload: DirectorStoryPayloadSchema, result: DirectorStoryResultSchema },
});
