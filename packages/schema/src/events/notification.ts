import * as z from "zod";
import { defineEventSchemas } from "./map";

/** V14-T08, 03 §2: something worth an OS notification (shown only while the window is in the background, 13 §12). */
export const NotificationRaisedSchema = z.strictObject({
  kind: z.enum(["drafts_ready", "export_done", "paused"]),
  title: z.string(),
  body: z.string(),
  target: z.strictObject({ projectId: z.string(), nodeId: z.string().optional(), sceneId: z.string().optional() }),
});
export type NotificationRaised = z.infer<typeof NotificationRaisedSchema>;

declare module "./map" {
  interface EventMap {
    "notification.raised": NotificationRaised;
  }
}
defineEventSchemas({ "notification.raised": NotificationRaisedSchema });
