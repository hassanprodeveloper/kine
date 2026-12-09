// brain.state and brain.options (DL-134, spec 18 §2).
import * as z from "zod";
import { BrainSettingsSchema } from "../brain";
import { defineQuerySchemas } from "./map";

export const BrainStatePayloadSchema = z.strictObject({});
export const BrainStateResultSchema = z.strictObject({
  brain: BrainSettingsSchema,
  session: z.strictObject({
    state: z.enum(["none", "warm", "stale", "reset"]),
    estTokens: z.number().int().nonnegative(),
    turns: z.number().int().nonnegative(),
    lastTurnAt: z.number().nullable(),
    rebuildReason: z.string().optional(),
  }),
  totals: z.strictObject({
    input: z.number().nonnegative(),
    output: z.number().nonnegative(),
    cacheRead: z.number().nonnegative(),
    cacheWrite: z.number().nonnegative(),
  }),
  lastHitRatio: z.number().nullable(),
});

/** `brain.options {}` (app stream): the providers a film can pick, with their models and effort levels. */
export const BrainOptionsPayloadSchema = z.strictObject({});
export const BrainOptionsResultSchema = z.strictObject({
  providers: z.array(
    z.strictObject({
      id: z.string(),
      displayName: z.string(),
      status: z.enum(["installed", "outdated"]),
      models: z.union([z.array(z.strictObject({ id: z.string(), label: z.string() })), z.literal("free-text")]),
      effortLevels: z.array(z.string()),
    }),
  ),
  default: BrainSettingsSchema,
});

declare module "./map" {
  interface QueryMap {
    "brain.state": { payload: z.input<typeof BrainStatePayloadSchema>; result: z.output<typeof BrainStateResultSchema> };
    "brain.options": { payload: z.input<typeof BrainOptionsPayloadSchema>; result: z.output<typeof BrainOptionsResultSchema> };
  }
}

defineQuerySchemas({
  "brain.state": { payload: BrainStatePayloadSchema, result: BrainStateResultSchema },
  "brain.options": { payload: BrainOptionsPayloadSchema, result: BrainOptionsResultSchema },
});
