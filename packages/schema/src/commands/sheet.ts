import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// Sheet commands (03 §3 `sheet`; Q-2-19, Q-2-51).
/** `sheet.generate` (→ card.generate): `prompt` / `modelId` default to the look's template and the project's image model. */
export const SheetGenerateExistingSchema = z.strictObject({
  lookId: UlidSchema,
  prompt: z.string().trim().min(1).optional(),
  /** The look description typed in the Generate sheet dialog (DL-85); used for the default prompt when `prompt` is omitted. */
  description: z.string().trim().optional(),
  modelId: z.string().min(1).optional(),
});
export const SheetGeneratePayloadSchema = SheetGenerateExistingSchema;

/** `sheet.writePrompt` (S4-T03, W12; DL-84): Claude writes the sheet prompt of one existing variant; nothing is created. */
export const SheetWritePromptPayloadSchema = z.strictObject({
  lookId: UlidSchema,
  referenceAssetIds: z.array(UlidSchema).default([]),
  skillIds: z.array(z.string()).default([]),
  /** The look description typed in the dialog (DL-85); replaces the stored one in the step input. */
  description: z.string().trim().optional(),
  modelId: z.string().min(1).optional(),
});
export const SheetWritePromptResultSchema = z.strictObject({ prompt: z.string().min(1) });
export const SheetGenerateResultSchema = z.strictObject({ cardId: UlidSchema, takeIds: z.array(UlidSchema) });

/** `sheet.upload` (S4-T02, A-31; DL-84): one picked PNG/JPG becomes a take of an existing variant's sheet; the file path comes from `sheet.probeUpload`. */
export const SheetUploadPayloadSchema = z.strictObject({
  lookId: UlidSchema,
  path: z.string().min(1),
});
export const SheetUploadResultSchema = z.strictObject({ lookId: UlidSchema, cardId: UlidSchema, takeId: UlidSchema });

declare module "./map" {
  interface CommandMap {
    "sheet.generate": { payload: z.input<typeof SheetGeneratePayloadSchema>; result: z.output<typeof SheetGenerateResultSchema> };
    "sheet.writePrompt": { payload: z.input<typeof SheetWritePromptPayloadSchema>; result: z.output<typeof SheetWritePromptResultSchema> };
    "sheet.upload": { payload: z.input<typeof SheetUploadPayloadSchema>; result: z.output<typeof SheetUploadResultSchema> };
  }
}

defineCommandSchemas({
  "sheet.generate": { payload: SheetGeneratePayloadSchema, result: SheetGenerateResultSchema },
  "sheet.writePrompt": { payload: SheetWritePromptPayloadSchema, result: SheetWritePromptResultSchema },
  "sheet.upload": { payload: SheetUploadPayloadSchema, result: SheetUploadResultSchema },
});
