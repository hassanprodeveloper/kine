import * as z from "zod";
import { defineCommandSchemas } from "./map";

/** Schema-side copy of the manifest ids (`packages/core/src/transcribe/models.ts`); a core test checks they are equal. */
export const TRANSCRIBE_MODEL_IDS = ["whisper-tiny", "whisper-small", "whisper-large-v3-turbo"] as const;
export const TranscribeModelIdSchema = z.enum(TRANSCRIBE_MODEL_IDS);
export const TranscribeModelStateSchema = z.enum(["absent", "downloading", "ready", "failed"]);

// transcribe.* (E8-T01b, DL-134 (8), A-E8-2): the engine downloads a model only on this command, sent after the user confirms the size dialog.
export const TranscribeDownloadModelCommandPayloadSchema = z.strictObject({ modelId: TranscribeModelIdSchema });
export const TranscribeDownloadModelCommandResultSchema = z.strictObject({ state: TranscribeModelStateSchema });
export const TranscribeCancelDownloadCommandPayloadSchema = z.strictObject({ modelId: TranscribeModelIdSchema });
export const TranscribeCancelDownloadCommandResultSchema = z.strictObject({ cancelled: z.boolean() });
export const TranscribeRemoveModelCommandPayloadSchema = z.strictObject({ modelId: TranscribeModelIdSchema });
export const TranscribeRemoveModelCommandResultSchema = z.strictObject({ removed: z.boolean() });

// transcribe.run / cancel (E8-T01c, A-E8-3): per-asset local transcription, session-only, stream `project`.
export const TRANSCRIBE_LANGUAGES = ["auto", "en", "es", "it", "fr", "de", "pt", "ru", "ja", "zh"] as const; // upstream transcription/languages.ts plus auto-detect (A-E8-4)
export const TranscribeLanguageSchema = z.enum(TRANSCRIBE_LANGUAGES);
export const TranscribeRunCommandPayloadSchema = z.strictObject({
  assetIds: z.array(z.string().min(1)).min(1).max(200).refine((a) => new Set(a).size === a.length, "assetIds must be unique"),
  modelId: TranscribeModelIdSchema,
  language: TranscribeLanguageSchema,
});
export const TranscribeRunCommandResultSchema = z.strictObject({ runId: z.string().min(1) });
export const TranscribeCancelCommandPayloadSchema = z.strictObject({ runId: z.string().min(1) });
export const TranscribeCancelCommandResultSchema = z.strictObject({ cancelled: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "transcribe.downloadModel": { payload: z.input<typeof TranscribeDownloadModelCommandPayloadSchema>; result: z.output<typeof TranscribeDownloadModelCommandResultSchema> };
    "transcribe.cancelDownload": { payload: z.input<typeof TranscribeCancelDownloadCommandPayloadSchema>; result: z.output<typeof TranscribeCancelDownloadCommandResultSchema> };
    "transcribe.removeModel": { payload: z.input<typeof TranscribeRemoveModelCommandPayloadSchema>; result: z.output<typeof TranscribeRemoveModelCommandResultSchema> };
    "transcribe.run": { payload: z.input<typeof TranscribeRunCommandPayloadSchema>; result: z.output<typeof TranscribeRunCommandResultSchema> };
    "transcribe.cancel": { payload: z.input<typeof TranscribeCancelCommandPayloadSchema>; result: z.output<typeof TranscribeCancelCommandResultSchema> };
  }
}

defineCommandSchemas({
  "transcribe.downloadModel": { payload: TranscribeDownloadModelCommandPayloadSchema, result: TranscribeDownloadModelCommandResultSchema },
  "transcribe.cancelDownload": { payload: TranscribeCancelDownloadCommandPayloadSchema, result: TranscribeCancelDownloadCommandResultSchema },
  "transcribe.removeModel": { payload: TranscribeRemoveModelCommandPayloadSchema, result: TranscribeRemoveModelCommandResultSchema },
  "transcribe.run": { payload: TranscribeRunCommandPayloadSchema, result: TranscribeRunCommandResultSchema },
  "transcribe.cancel": { payload: TranscribeCancelCommandPayloadSchema, result: TranscribeCancelCommandResultSchema },
});

export type TranscribeModelId = z.infer<typeof TranscribeModelIdSchema>;
