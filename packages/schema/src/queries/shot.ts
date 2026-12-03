import * as z from "zod";
import { UlidSchema } from "../ids";
import { PromptLintIssueSchema, ShotCutSchema } from "../shotspec";
import { defineQuerySchemas } from "./map";

/** `shot.cuts {shotId}` (03, DL-V7-T11): the cuts of one shot, ordered by `ord`. */
export const ShotCutsPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotCutsResultSchema = z.strictObject({ cuts: z.array(ShotCutSchema) });

declare module "./map" {
  interface QueryMap {
    "shot.cuts": { payload: z.input<typeof ShotCutsPayloadSchema>; result: z.output<typeof ShotCutsResultSchema> };
  }
}

defineQuerySchemas({ "shot.cuts": { payload: ShotCutsPayloadSchema, result: ShotCutsResultSchema } });

/** `shot.promptPreview {shotId}` (03, DL-V7-T11): what Generate would send for the shot, its lint and the formatter output. */
export const ShotPromptPreviewPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotPromptPreviewResultSchema = z.strictObject({
  source: z.enum(["override", "formatted"]),
  prompt: z.string(),
  formatted: z.string(),
  negative: z.string().nullable(),
  truncatedFields: z.array(z.string()),
  chars: z.number().int().min(0),
  maxChars: z.number().int().min(1),
  modelId: z.string(),
  lint: z.array(PromptLintIssueSchema),
});

declare module "./map" {
  interface QueryMap {
    "shot.promptPreview": { payload: z.input<typeof ShotPromptPreviewPayloadSchema>; result: z.output<typeof ShotPromptPreviewResultSchema> };
  }
}

defineQuerySchemas({ "shot.promptPreview": { payload: ShotPromptPreviewPayloadSchema, result: ShotPromptPreviewResultSchema } });
