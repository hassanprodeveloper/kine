import * as z from "zod";
import { TranscribeModelIdSchema, TranscribeModelStateSchema } from "../commands/transcribe";
import { defineEventSchemas } from "./map";

/** E8-T01b: a model's download state; at most every 500 ms while downloading and once on each state change. Never carries a URL. */
export const TranscribeModelEventSchema = z.strictObject({
  modelId: TranscribeModelIdSchema,
  state: TranscribeModelStateSchema,
  receivedBytes: z.number().int().nonnegative(),
  totalBytes: z.number().int().nonnegative(),
  error: z.string().optional(),
});

/** E8-T01c: run progress, at most every 500 ms and on each state change; never carries segments (A-E0-8). */
export const TranscribeProgressEventSchema = z.strictObject({
  runId: z.string().min(1),
  state: z.enum(["running", "done", "failed", "cancelled"]),
  doneAssets: z.number().int().nonnegative(),
  totalAssets: z.number().int().positive(),
  pct: z.number().min(0).max(100),
});

declare module "./map" {
  interface EventMap {
    "transcribe.model": z.infer<typeof TranscribeModelEventSchema>;
    "transcribe.progress": z.infer<typeof TranscribeProgressEventSchema>;
  }
}
defineEventSchemas({ "transcribe.model": TranscribeModelEventSchema, "transcribe.progress": TranscribeProgressEventSchema });
