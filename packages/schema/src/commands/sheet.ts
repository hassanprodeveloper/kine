import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// Sheet commands (03 §3 `sheet`; Q-2-19, Q-2-51).
/** `sheet.generate` (→ card.generate): `prompt` / `modelId` default to the look's template and the project's image model. */
export const SheetGeneratePayloadSchema = z.strictObject({
  lookId: UlidSchema,
  prompt: z.string().trim().min(1).optional(),
  modelId: z.string().min(1).optional(),
});
export const SheetGenerateResultSchema = z.strictObject({ cardId: UlidSchema, takeIds: z.array(UlidSchema) });

/** `sheet.upload`: the engine asks the host for a file; closing the dialog answers `{cancelled: true}`. */
export const SheetUploadPayloadSchema = z.strictObject({ lookId: UlidSchema });
export const SheetUploadResultSchema = z.union([
  z.strictObject({ cardId: UlidSchema, takeId: UlidSchema }),
  z.strictObject({ cancelled: z.literal(true) }),
]);

declare module "./map" {
  interface CommandMap {
    "sheet.generate": { payload: z.input<typeof SheetGeneratePayloadSchema>; result: z.output<typeof SheetGenerateResultSchema> };
    "sheet.upload": { payload: z.input<typeof SheetUploadPayloadSchema>; result: z.output<typeof SheetUploadResultSchema> };
  }
}

defineCommandSchemas({
  "sheet.generate": { payload: SheetGeneratePayloadSchema, result: SheetGenerateResultSchema },
  "sheet.upload": { payload: SheetUploadPayloadSchema, result: SheetUploadResultSchema },
});
