import * as z from "zod";
import { AppSettingsSchemas, type AppSettings, type AppSettingsKey } from "../settings";
import { defineEventSchemas } from "./map";

/** Keys that have their own events (`llm.status`) or are engine-internal; never carried by `settings.updated`. */
const EXCLUDED = new Set<string>(["llm.status", "tracker.latencyEwma"]);

/**
 * 03 §2 `settings.updated` (app): the changed settings keys with their new whole values (Q-1-95).
 * Built with `z.custom` because `.partial()` would re-apply every key's default.
 */
export const SettingsUpdatedSchema = z.strictObject({
  changes: z.custom<Partial<AppSettings>>((v) => {
    if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
    return Object.entries(v).every(([k, val]) => {
      if (EXCLUDED.has(k) || !(k in AppSettingsSchemas)) return false;
      return AppSettingsSchemas[k as AppSettingsKey].safeParse(val).success;
    });
  }, "changes must hold valid, event-eligible AppSettings keys"),
});
export type SettingsUpdatedEvent = z.infer<typeof SettingsUpdatedSchema>;

declare module "./map" {
  interface EventMap {
    "settings.updated": z.infer<typeof SettingsUpdatedSchema>;
  }
}
defineEventSchemas({ "settings.updated": SettingsUpdatedSchema });
