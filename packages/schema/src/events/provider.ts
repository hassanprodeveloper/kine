import * as z from "zod";
import { defineEventSchemas } from "./map";

/** 03 §2 `provider.status` (app): provider, state, reason. */
export const ProviderStatusSchema = z.strictObject({
  provider: z.string(),
  state: z.enum(["ok", "paused"]),
  reason: z.string().nullable().optional(),
});

declare module "./map" {
  interface EventMap {
    "provider.status": z.infer<typeof ProviderStatusSchema>;
  }
}
defineEventSchemas({ "provider.status": ProviderStatusSchema });
