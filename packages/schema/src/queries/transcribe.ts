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

// transcribe.result (E8-T01c): the segments of a session run, in source time. Never persisted.
export const TranscribeRunStateSchema = z.enum(["running", "done", "failed", "cancelled"]);
export const TranscribeSegmentSchema = z.strictObject({ text: z.string(), startMs: z.number().int().nonnegative(), endMs: z.number().int().nonnegative() });
export const TranscribeResultPayloadSchema = z.strictObject({ runId: z.string().min(1) });
export const TranscribeResultResultSchema = z.strictObject({
  state: TranscribeRunStateSchema,
  transcripts: z.array(z.strictObject({ assetId: z.string().min(1), segments: z.array(TranscribeSegmentSchema) })),
  error: z.string().optional(),
});

declare module "./map" {
  interface QueryMap {
    "transcribe.models": { payload: z.input<typeof TranscribeModelsPayloadSchema>; result: z.output<typeof TranscribeModelsResultSchema> };
    "transcribe.result": { payload: z.input<typeof TranscribeResultPayloadSchema>; result: z.output<typeof TranscribeResultResultSchema> };
  }
}

defineQuerySchemas({
  "transcribe.models": { payload: TranscribeModelsPayloadSchema, result: TranscribeModelsResultSchema },
  "transcribe.result": { payload: TranscribeResultPayloadSchema, result: TranscribeResultResultSchema },
});

export type TranscribeModelsResult = z.output<typeof TranscribeModelsResultSchema>;
