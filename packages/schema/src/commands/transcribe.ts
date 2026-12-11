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

declare module "./map" {
  interface CommandMap {
    "transcribe.downloadModel": { payload: z.input<typeof TranscribeDownloadModelCommandPayloadSchema>; result: z.output<typeof TranscribeDownloadModelCommandResultSchema> };
    "transcribe.cancelDownload": { payload: z.input<typeof TranscribeCancelDownloadCommandPayloadSchema>; result: z.output<typeof TranscribeCancelDownloadCommandResultSchema> };
    "transcribe.removeModel": { payload: z.input<typeof TranscribeRemoveModelCommandPayloadSchema>; result: z.output<typeof TranscribeRemoveModelCommandResultSchema> };
  }
}

defineCommandSchemas({
  "transcribe.downloadModel": { payload: TranscribeDownloadModelCommandPayloadSchema, result: TranscribeDownloadModelCommandResultSchema },
  "transcribe.cancelDownload": { payload: TranscribeCancelDownloadCommandPayloadSchema, result: TranscribeCancelDownloadCommandResultSchema },
  "transcribe.removeModel": { payload: TranscribeRemoveModelCommandPayloadSchema, result: TranscribeRemoveModelCommandResultSchema },
});

export type TranscribeModelId = z.infer<typeof TranscribeModelIdSchema>;
