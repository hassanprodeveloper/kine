import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// Sheet commands (03 §3 `sheet`; Q-2-19, Q-2-51).
/** `sheet.generate` (→ card.generate): `prompt` / `modelId` default to the look's template and the project's image model. */
export const SheetGenerateExistingSchema = z.strictObject({
  lookId: UlidSchema,
  prompt: z.string().trim().min(1).optional(),
  modelId: z.string().min(1).optional(),
});
/** S4-T03 (W12): a new named variant of a subject (the look is created node-first), with the written prompt. */
export const SheetGenerateVariantSchema = z.strictObject({
  subjectId: UlidSchema,
  name: z.string().trim().min(1),
  description: z.string().default(""),
  referenceAssetIds: z.array(UlidSchema).default([]),
  skillIds: z.array(z.string()).default([]),
  modelId: z.string().min(1).optional(),
  prompt: z.string().trim().min(1),
});
export const SheetGeneratePayloadSchema = z.union([SheetGenerateExistingSchema, SheetGenerateVariantSchema]);

/** `sheet.writePrompt` (S4-T03, W12): Claude writes the sheet prompt; nothing is created. */
export const SheetWritePromptPayloadSchema = z.strictObject({
  subjectId: UlidSchema,
  name: z.string().trim().min(1),
  description: z.string().default(""),
  referenceAssetIds: z.array(UlidSchema).default([]),
  skillIds: z.array(z.string()).default([]),
  modelId: z.string().min(1).optional(),
});
export const SheetWritePromptResultSchema = z.strictObject({ prompt: z.string().min(1) });
export const SheetGenerateResultSchema = z.strictObject({ cardId: UlidSchema, takeIds: z.array(UlidSchema) });

/** `sheet.upload` (S4-T02, A-31): a new named variant from one picked PNG/JPG; the file path comes from `sheet.probeUpload`. */
export const SheetUploadPayloadSchema = z.strictObject({
  subjectId: UlidSchema,
  name: z.string().trim().min(1),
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
