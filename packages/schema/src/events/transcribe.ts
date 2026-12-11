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

declare module "./map" {
  interface EventMap {
    "transcribe.model": z.infer<typeof TranscribeModelEventSchema>;
  }
}
defineEventSchemas({ "transcribe.model": TranscribeModelEventSchema });
