import * as z from "zod";
import { EXPORT_CLIP_FORMATS, EXPORT_TIMELINE_FORMATS } from "../commands/export";
import { defineQuerySchemas } from "./map";

/** `export.formats` (Q-V16-2): which formats this computer can write; `reason` explains an unavailable one. */
export const ExportFormatsPayloadSchema = z.strictObject({});
export const ExportFormatsResultSchema = z.strictObject({
  formats: z.array(
    z.strictObject({
      format: z.enum([...EXPORT_CLIP_FORMATS, ...EXPORT_TIMELINE_FORMATS]),
      available: z.boolean(),
      reason: z.string().optional(),
    }),
  ),
});

declare module "./map" {
  interface QueryMap {
    "export.formats": { payload: z.input<typeof ExportFormatsPayloadSchema>; result: z.output<typeof ExportFormatsResultSchema> };
  }
}
defineQuerySchemas({ "export.formats": { payload: ExportFormatsPayloadSchema, result: ExportFormatsResultSchema } });
