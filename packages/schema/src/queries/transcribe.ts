// transcribe.models (E8-T01b): the local transcription models, their sizes and download state. Makes no network call.
import * as z from "zod";
import { TranscribeModelIdSchema, TranscribeModelStateSchema } from "../commands/transcribe";
import { defineQuerySchemas } from "./map";

export const TranscribeModelsPayloadSchema = z.strictObject({});
export const TranscribeModelsResultSchema = z.strictObject({
  models: z.array(
    z.strictObject({
      id: TranscribeModelIdSchema,
      name: z.string().min(1),
      description: z.string(),
      totalBytes: z.number().int().positive(),
      state: TranscribeModelStateSchema,
      receivedBytes: z.number().int().nonnegative(),
      error: z.string().optional(),
    }),
  ),
  defaultModelId: TranscribeModelIdSchema,
});

declare module "./map" {
  interface QueryMap {
    "transcribe.models": { payload: z.input<typeof TranscribeModelsPayloadSchema>; result: z.output<typeof TranscribeModelsResultSchema> };
  }
}

defineQuerySchemas({ "transcribe.models": { payload: TranscribeModelsPayloadSchema, result: TranscribeModelsResultSchema } });

export type TranscribeModelsResult = z.output<typeof TranscribeModelsResultSchema>;
