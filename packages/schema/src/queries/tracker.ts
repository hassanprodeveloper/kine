// tracker.activity (S5-T09b; U40): how many generations are running now, for the status bar.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const TrackerActivityPayloadSchema = z.strictObject({});
/** `running`: attempts in `submitting`, `generating` or `downloading` across every open project (the studio library is one of them). */
export const TrackerActivityResultSchema = z.strictObject({ running: z.number().int().nonnegative() });

declare module "./map" {
  interface QueryMap {
    "tracker.activity": {
      payload: z.input<typeof TrackerActivityPayloadSchema>;
      result: z.output<typeof TrackerActivityResultSchema>;
    };
  }
}

defineQuerySchemas({
  "tracker.activity": { payload: TrackerActivityPayloadSchema, result: TrackerActivityResultSchema },
});
