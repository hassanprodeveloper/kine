import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineQuerySchemas } from "./map";

// `sheet.promptPreview {lookId}` (03 §4, Q-2-22): the editable default sheet prompt and the model it will use.
export const SheetPromptPreviewPayloadSchema = z.strictObject({ lookId: UlidSchema });
export const SheetPromptPreviewResultSchema = z.strictObject({ prompt: z.string(), modelId: z.string() });

/**
 * `sheet.probeUpload {path?}` (S4-T02, A-31): header check and size of a picked image. Without `path` the engine opens the
 * host file dialog (PNG/JPG); `path` is null when it was cancelled.
 */
export const SheetProbeUploadPayloadSchema = z.strictObject({ path: z.string().min(1).optional() });
export const SheetProbeUploadResultSchema = z.strictObject({
  path: z.string().nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  ok: z.boolean(),
});

declare module "./map" {
  interface QueryMap {
    "sheet.probeUpload": {
      payload: z.input<typeof SheetProbeUploadPayloadSchema>;
      result: z.output<typeof SheetProbeUploadResultSchema>;
    };
    "sheet.promptPreview": {
      payload: z.input<typeof SheetPromptPreviewPayloadSchema>;
      result: z.output<typeof SheetPromptPreviewResultSchema>;
    };
  }
}

defineQuerySchemas({
  "sheet.probeUpload": { payload: SheetProbeUploadPayloadSchema, result: SheetProbeUploadResultSchema },
  "sheet.promptPreview": { payload: SheetPromptPreviewPayloadSchema, result: SheetPromptPreviewResultSchema },
});
