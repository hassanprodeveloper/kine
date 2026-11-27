import * as z from "zod";
import { defineEventSchemas } from "./map";

// Volatile events (03 §2): seq 0, never stored.
export const DownloadProgressSchema = z.strictObject({
  assetId: z.string(),
  bytesDone: z.number(),
  bytesTotal: z.number().nullable(),
});

export const LlmProgressSchema = z.strictObject({ runId: z.string(), phase: z.string() });

export const ExportProgressSchema = z.strictObject({ exportId: z.string(), pct: z.number() });

declare module "./map" {
  interface EventMap {
    "download.progress": z.infer<typeof DownloadProgressSchema>;
    "llm.progress": z.infer<typeof LlmProgressSchema>;
    "export.progress": z.infer<typeof ExportProgressSchema>;
  }
}
defineEventSchemas({
  "download.progress": DownloadProgressSchema,
  "llm.progress": LlmProgressSchema,
  "export.progress": ExportProgressSchema,
});
