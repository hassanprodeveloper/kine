import * as z from "zod";
import { defineEventSchemas } from "./map";

/** 03 §2: id, version, approved_at. */
export const ScriptVersionAddedSchema = z.strictObject({
  id: z.string(),
  version: z.number().int(),
  approved_at: z.number().nullable().optional(),
});

export const ScriptApprovedSchema = z.strictObject({
  id: z.string(),
  version: z.number().int(),
  approved_at: z.number(),
});

declare module "./map" {
  interface EventMap {
    "script.version.added": z.infer<typeof ScriptVersionAddedSchema>;
    "script.approved": z.infer<typeof ScriptApprovedSchema>;
  }
}
defineEventSchemas({
  "script.version.added": ScriptVersionAddedSchema,
  "script.approved": ScriptApprovedSchema,
});
