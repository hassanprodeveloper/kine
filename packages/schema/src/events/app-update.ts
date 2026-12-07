import * as z from "zod";
import { defineEventSchemas } from "./map";

/** V15-T02, 03 §2, 15 §4: a newer release exists on the public GitHub Releases page. Nothing is downloaded by the app. */
export const AppUpdateAvailableSchema = z.strictObject({
  version: z.string().min(1),
  url: z.string().min(1),
  prerelease: z.boolean(),
  publishedAt: z.string().nullable(),
});
export type AppUpdateAvailableEvent = z.infer<typeof AppUpdateAvailableSchema>;

declare module "./map" {
  interface EventMap {
    "app.updateAvailable": z.infer<typeof AppUpdateAvailableSchema>;
  }
}
defineEventSchemas({ "app.updateAvailable": AppUpdateAvailableSchema });
