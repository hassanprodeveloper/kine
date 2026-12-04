import * as z from "zod";
import { UlidSchema } from "../ids";
import { SheetInspectOutputSchema } from "../llm/sheet-inspect";
import { defineCommandSchemas } from "./map";

// Sheet commands (03 §3 `sheet`; Q-2-19, Q-2-51).
/** `sheet.generate` (→ card.generate): `prompt` / `modelId` default to the look's template and the project's image model. */
export const SheetGenerateExistingSchema = z.strictObject({
  lookId: UlidSchema,
  prompt: z.string().trim().min(1).optional(),
  /** The look description typed in the Generate sheet dialog (DL-85); used for the default prompt when `prompt` is omitted. */
  description: z.string().trim().optional(),
  modelId: z.string().min(1).optional(),
  /** V4-T10 (DL-115): make a cheap draft first; unset follows the project default. */
  draft: z.boolean().optional(),
  /** V2-T07: spend again even when a live take of the same intent exists. */
  force: z.boolean().optional(),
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
  /** DL-98: `revise` / `extend` write from an existing take (`fromTakeId`). */
  mode: z.enum(["new", "revise", "extend"]).default("new"),
  fromTakeId: UlidSchema.optional(),
});
export const SheetWritePromptResultSchema = z.strictObject({ prompt: z.string().min(1) });
export const SheetGenerateResultSchema = z.strictObject({ cardId: UlidSchema, takeIds: z.array(UlidSchema), deduped: z.literal(true).optional() });

/** `sheet.upload` (S4-T02, A-31; DL-84): one picked PNG/JPG becomes a take of an existing variant's sheet; the file path comes from `sheet.probeUpload`. */
export const SheetUploadPayloadSchema = z.strictObject({
  lookId: UlidSchema,
  path: z.string().min(1),
});
export const SheetUploadResultSchema = z.strictObject({ lookId: UlidSchema, cardId: UlidSchema, takeId: UlidSchema });

/** DL-98: revise or extend a sheet take; a new take is created. */
export const SheetRevisePayloadSchema = z.strictObject({
  lookId: UlidSchema,
  /** Omitted = edit by prompt (V4-T04): the take whose image is the look's locked sheet. */
  fromTakeId: UlidSchema.optional(),
  instruction: z.string().trim().min(1),
  issueIds: z.array(UlidSchema).optional(),
  mode: z.enum(["revise", "extend"]),
  modelId: z.string().min(1).optional(),
});
export const SheetReviseResultSchema = z.strictObject({ takeId: UlidSchema });

/** DL-98: Claude inspects one sheet take; the result is the step output. */
export const SheetInspectPayloadSchema = z.strictObject({ lookId: UlidSchema, takeId: UlidSchema });
export const SheetInspectResultSchema = SheetInspectOutputSchema;

declare module "./map" {
  interface CommandMap {
    "sheet.generate": { payload: z.input<typeof SheetGeneratePayloadSchema>; result: z.output<typeof SheetGenerateResultSchema> };
    "sheet.writePrompt": { payload: z.input<typeof SheetWritePromptPayloadSchema>; result: z.output<typeof SheetWritePromptResultSchema> };
    "sheet.upload": { payload: z.input<typeof SheetUploadPayloadSchema>; result: z.output<typeof SheetUploadResultSchema> };
    "sheet.revise": { payload: z.input<typeof SheetRevisePayloadSchema>; result: z.output<typeof SheetReviseResultSchema> };
    "sheet.inspect": { payload: z.input<typeof SheetInspectPayloadSchema>; result: z.output<typeof SheetInspectResultSchema> };
  }
}

defineCommandSchemas({
  "sheet.generate": { payload: SheetGeneratePayloadSchema, result: SheetGenerateResultSchema },
  "sheet.writePrompt": { payload: SheetWritePromptPayloadSchema, result: SheetWritePromptResultSchema },
  "sheet.upload": { payload: SheetUploadPayloadSchema, result: SheetUploadResultSchema },
  "sheet.revise": { payload: SheetRevisePayloadSchema, result: SheetReviseResultSchema },
  "sheet.inspect": { payload: SheetInspectPayloadSchema, result: SheetInspectResultSchema },
});
