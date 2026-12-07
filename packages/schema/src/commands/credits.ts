import * as z from "zod";
import { CreditEntryInputSchema, CreditFlagSchema } from "../credits";
import { defineCommandSchemas } from "./map";

// credits.upsert / credits.delete (V12-T06, 03 §3 `credits`). No event: the ledger is read on demand.
export const CreditsUpsertPayloadSchema = z.strictObject({ entry: CreditEntryInputSchema });
export const CreditsUpsertResultSchema = z.strictObject({ id: z.string() });
export const CreditsDeletePayloadSchema = z.strictObject({ id: z.string().min(1) });
export const CreditsDeleteResultSchema = z.strictObject({ id: z.string() });
export const CreditsWriteManifestPayloadSchema = z.strictObject({});
export const CreditsWriteManifestResultSchema = z.strictObject({
  relPath: z.literal("deliverable/manifest.json"),
  entries: z.number().int(),
  flags: z.array(CreditFlagSchema),
});

declare module "./map" {
  interface CommandMap {
    "credits.upsert": { payload: z.input<typeof CreditsUpsertPayloadSchema>; result: z.output<typeof CreditsUpsertResultSchema> };
    "credits.delete": { payload: z.input<typeof CreditsDeletePayloadSchema>; result: z.output<typeof CreditsDeleteResultSchema> };
    "credits.writeManifest": { payload: z.input<typeof CreditsWriteManifestPayloadSchema>; result: z.output<typeof CreditsWriteManifestResultSchema> };
  }
}

defineCommandSchemas({
  "credits.upsert": { payload: CreditsUpsertPayloadSchema, result: CreditsUpsertResultSchema },
  "credits.delete": { payload: CreditsDeletePayloadSchema, result: CreditsDeleteResultSchema },
  "credits.writeManifest": { payload: CreditsWriteManifestPayloadSchema, result: CreditsWriteManifestResultSchema },
});
