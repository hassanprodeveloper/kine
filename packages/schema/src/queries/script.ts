import * as z from "zod";
import { SCRIPT_SOURCES } from "../entities";
import { UlidSchema } from "../ids";
import { defineQuerySchemas } from "./map";

// `script.versions {}` (03 §4, Q-1-99): every script_version row; text from `script/vNNN.md` only for the latest, approved and requested version.
/** `versionId` asks for that version's text too (older versions come back without text). */
export const ScriptVersionsPayloadSchema = z.strictObject({ versionId: UlidSchema.optional() });
export const ScriptVersionEntrySchema = z.strictObject({
  id: UlidSchema,
  version: z.number().int().positive(),
  source: z.enum(SCRIPT_SOURCES),
  sha256: z.string(),
  createdAt: z.number(),
  approvedAt: z.number().nullable(),
  /** Only for the latest, the approved and the requested version (Q-1-102): one result stays under the 4 MB cap. */
  text: z.string().optional(),
});
export const ScriptVersionsResultSchema = z.array(ScriptVersionEntrySchema);
export type ScriptVersionEntry = z.output<typeof ScriptVersionEntrySchema>;

declare module "./map" {
  interface QueryMap {
    "script.versions": {
      payload: z.input<typeof ScriptVersionsPayloadSchema>;
      result: z.output<typeof ScriptVersionsResultSchema>;
    };
  }
}

defineQuerySchemas({
  "script.versions": { payload: ScriptVersionsPayloadSchema, result: ScriptVersionsResultSchema },
});
