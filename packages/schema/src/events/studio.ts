import * as z from "zod";
import { defineEventSchemas } from "./map";

/** Spec 16 §8: submission fields only (`refineState`, `refineNote`, `refinedPrompt` on done, `deletedAt`). */
export const StudioUpdatedSchema = z.strictObject({
  refineState: z.enum(["pending", "running", "done", "skipped", "failed"]).optional(),
  refineNote: z.string().nullable().optional(),
  refinedPrompt: z.string().nullable().optional(),
  deletedAt: z.number().nullable().optional(),
});

declare module "./map" {
  interface EventMap {
    "studio.updated": z.infer<typeof StudioUpdatedSchema>;
  }
}
defineEventSchemas({ "studio.updated": StudioUpdatedSchema });
