import * as z from "zod";
import { EditorCreditSchema } from "../editor";
import { defineCommandSchemas } from "./map";

// E5-T05a (A-E5-9, DL-134 (6)): Freesound search and import. Only CC0 and CC-BY rows ever reach the engine.
export const FreesoundResultSchema = z.strictObject({
  soundId: z.number().int().positive(),
  name: z.string(),
  author: z.string(),
  license: z.enum(["cc0", "cc-by"]),
  licenseName: z.string(),
  durationMs: z.number().int().min(0),
  url: z.string().url(),
});
export type FreesoundResult = z.infer<typeof FreesoundResultSchema>;

export const SoundSearchCommandPayloadSchema = z.strictObject({ query: z.string().min(1).max(200), page: z.number().int().min(1).default(1) });
export const SoundSearchCommandResultSchema = z.strictObject({ count: z.number().int().min(0), next: z.boolean(), results: z.array(FreesoundResultSchema) });
export const SoundImportCommandPayloadSchema = z.strictObject({ soundId: z.number().int().positive() });
export const SoundImportCommandResultSchema = z.strictObject({
  assetId: z.string().min(1),
  durationMs: z.number().int().min(0),
  name: z.string(),
  credit: EditorCreditSchema,
});

declare module "./map" {
  interface CommandMap {
    "sound.search": { payload: z.input<typeof SoundSearchCommandPayloadSchema>; result: z.output<typeof SoundSearchCommandResultSchema> };
    "sound.import": { payload: z.input<typeof SoundImportCommandPayloadSchema>; result: z.output<typeof SoundImportCommandResultSchema> };
  }
}

defineCommandSchemas({
  "sound.search": { payload: SoundSearchCommandPayloadSchema, result: SoundSearchCommandResultSchema },
  "sound.import": { payload: SoundImportCommandPayloadSchema, result: SoundImportCommandResultSchema },
});
