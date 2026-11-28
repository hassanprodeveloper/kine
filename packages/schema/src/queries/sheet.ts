import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineQuerySchemas } from "./map";

// `sheet.promptPreview {lookId}` (03 §4, Q-2-22): the editable default sheet prompt and the model it will use.
export const SheetPromptPreviewPayloadSchema = z.strictObject({ lookId: UlidSchema });
export const SheetPromptPreviewResultSchema = z.strictObject({ prompt: z.string(), modelId: z.string() });

declare module "./map" {
  interface QueryMap {
    "sheet.promptPreview": {
      payload: z.input<typeof SheetPromptPreviewPayloadSchema>;
      result: z.output<typeof SheetPromptPreviewResultSchema>;
    };
  }
}

defineQuerySchemas({
  "sheet.promptPreview": { payload: SheetPromptPreviewPayloadSchema, result: SheetPromptPreviewResultSchema },
});
