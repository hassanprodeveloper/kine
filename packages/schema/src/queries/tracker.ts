// tracker.activity (S5-T09b; U40): how many generations are running now, for the status bar.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const TrackerActivityPayloadSchema = z.strictObject({});
/** `running`: attempts in `submitting`, `generating` or `downloading` across every open project (the studio library is one of them). */
export const TrackerActivityResultSchema = z.strictObject({ running: z.number().int().nonnegative() });

export const TrackerRunningPayloadSchema = z.strictObject({});
export const TrackerRunningItemSchema = z.strictObject({
  attemptId: z.string(),
  kind: z.enum(["sheet", "shot_video", "studio"]),
  label: z.string(),
  modelName: z.string(),
  state: z.enum(["submitting", "generating", "downloading"]),
  startedAt: z.number().int(),
  target: z.strictObject({
    subjectId: z.string().optional(),
    lookId: z.string().optional(),
    cardId: z.string().optional(),
    nodeId: z.string().optional(),
  }),
});
/** DL-83: the running attempts (the set `tracker.activity` counts) grouped by project; the studio library is "Studio". */
export const TrackerRunningResultSchema = z.strictObject({
  groups: z.array(z.strictObject({ projectId: z.string(), projectName: z.string(), items: z.array(TrackerRunningItemSchema) })),
});
export type TrackerRunningResult = z.output<typeof TrackerRunningResultSchema>;

declare module "./map" {
  interface QueryMap {
    "tracker.activity": {
      payload: z.input<typeof TrackerActivityPayloadSchema>;
      result: z.output<typeof TrackerActivityResultSchema>;
    };
  }
}

declare module "./map" {
  interface QueryMap {
    "tracker.running": {
      payload: z.input<typeof TrackerRunningPayloadSchema>;
      result: z.output<typeof TrackerRunningResultSchema>;
    };
  }
}

defineQuerySchemas({
  "tracker.activity": { payload: TrackerActivityPayloadSchema, result: TrackerActivityResultSchema },
  "tracker.running": { payload: TrackerRunningPayloadSchema, result: TrackerRunningResultSchema },
});
