import * as z from "zod";
import { UlidSchema } from "../ids";
import { ScriptReviewOutputSchema } from "../script-review";
import { defineCommandSchemas } from "./map";

// Script commands (03 §3 `script`; 04 §7 lock). `script.generate` belongs to slice 8 (Q-1-47).
/** 03 §1: a message is capped at 4 MB; the script is the largest, measured in UTF-8 bytes. */
export const SCRIPT_MAX_BYTES = 4 * 1024 * 1024;
const utf8Bytes = (s: string): number => new TextEncoder().encode(s).length;

export const ScriptTextSchema = z
  .string()
  .refine((s) => s.trim() !== "", "script text is empty")
  .refine((s) => utf8Bytes(s) <= SCRIPT_MAX_BYTES, "script is larger than 4 MB");

export const ScriptPastePayloadSchema = z.strictObject({ text: ScriptTextSchema });
export const ScriptEditPayloadSchema = z.strictObject({ text: ScriptTextSchema });
export const ScriptSaveResultSchema = z.strictObject({ versionId: UlidSchema, version: z.number().int().positive() });
export const ScriptApprovePayloadSchema = z.strictObject({ versionId: UlidSchema });
export const ScriptApproveResultSchema = z.strictObject({ scenesNodeId: UlidSchema, existing: z.boolean() });
export const ScriptDuplicatePayloadSchema = z.strictObject({ versionId: UlidSchema });
/** DL-69: the new, unapproved version n+1. */
export const ScriptDuplicateResultSchema = z.strictObject({ versionId: UlidSchema });
/** `script.review {}` (V5-T05, DL-121): one Claude pass over the script; returns the problem list, changes nothing. */
export const ScriptReviewPayloadSchema = z.strictObject({});
export const ScriptReviewResultSchema = z.strictObject({ runId: z.string(), review: ScriptReviewOutputSchema });

declare module "./map" {
  interface CommandMap {
    "script.paste": { payload: z.input<typeof ScriptPastePayloadSchema>; result: z.output<typeof ScriptSaveResultSchema> };
    "script.edit": { payload: z.input<typeof ScriptEditPayloadSchema>; result: z.output<typeof ScriptSaveResultSchema> };
    "script.approve": { payload: z.input<typeof ScriptApprovePayloadSchema>; result: z.output<typeof ScriptApproveResultSchema> };
    "script.duplicate": { payload: z.input<typeof ScriptDuplicatePayloadSchema>; result: z.output<typeof ScriptDuplicateResultSchema> };
    "script.review": { payload: z.input<typeof ScriptReviewPayloadSchema>; result: z.output<typeof ScriptReviewResultSchema> };
  }
}

defineCommandSchemas({
  "script.paste": { payload: ScriptPastePayloadSchema, result: ScriptSaveResultSchema },
  "script.edit": { payload: ScriptEditPayloadSchema, result: ScriptSaveResultSchema },
  "script.approve": { payload: ScriptApprovePayloadSchema, result: ScriptApproveResultSchema },
  "script.duplicate": { payload: ScriptDuplicatePayloadSchema, result: ScriptDuplicateResultSchema },
  "script.review": { payload: ScriptReviewPayloadSchema, result: ScriptReviewResultSchema },
});
