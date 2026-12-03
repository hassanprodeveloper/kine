import * as z from "zod";
import { defineEventSchemas } from "./map";

export const CONNECTIVITY_DEVICE_STATES = ["online", "offline", "recovering"] as const;
export const CONNECTIVITY_TARGET_STATES = ["reachable", "suspect", "unreachable", "recovering"] as const;

/** 09 §1 `connectivity.changed` (app): device state, per-target state, and how many jobs the offline pause holds. */
export const ConnectivityChangedSchema = z.strictObject({
  device: z.enum(CONNECTIVITY_DEVICE_STATES),
  targets: z.record(z.string(), z.enum(CONNECTIVITY_TARGET_STATES)),
  paused: z.number().int().nonnegative(),
});
export type ConnectivityChangedEvent = z.infer<typeof ConnectivityChangedSchema>;

declare module "./map" {
  interface EventMap {
    "connectivity.changed": z.infer<typeof ConnectivityChangedSchema>;
  }
}
defineEventSchemas({ "connectivity.changed": ConnectivityChangedSchema });
