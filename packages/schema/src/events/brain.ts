import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineEventSchemas } from "./map";

/** `brain.updated` (spec 18, 03 §2): the film's brain or its session changed; the renderer refetches `brain.state`. */
export const BrainUpdatedSchema = z.strictObject({
  projectId: UlidSchema,
  state: z.enum(["none", "warm", "stale", "reset"]),
  rebuildReason: z.string().optional(),
  estTokens: z.number().int().nonnegative(),
  turns: z.number().int().nonnegative(),
});

declare module "./map" {
  interface EventMap {
    "brain.updated": z.infer<typeof BrainUpdatedSchema>;
  }
}
defineEventSchemas({ "brain.updated": BrainUpdatedSchema });
