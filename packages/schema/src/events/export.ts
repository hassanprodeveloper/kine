import * as z from "zod";
import { ExportStateSchema } from "../entities";
import { KineErrorSchema } from "../errors";
import { defineEventSchemas } from "./map";

/** `export.updated` (03 §2, persisted): the job's state after a change. `export.progress` stays volatile in `progress.ts`. */
export const ExportUpdatedSchema = z.strictObject({
  exportId: z.string(),
  state: ExportStateSchema,
  progress: z.number().int().min(0).max(100),
  out_rel_path: z.string().nullable(),
  error: KineErrorSchema.nullable(),
});

declare module "./map" {
  interface EventMap {
    "export.updated": z.infer<typeof ExportUpdatedSchema>;
  }
}
defineEventSchemas({ "export.updated": ExportUpdatedSchema });
