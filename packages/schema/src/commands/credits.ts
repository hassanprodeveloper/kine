import * as z from "zod";
import { CreditEntryInputSchema } from "../credits";
import { defineCommandSchemas } from "./map";

// credits.upsert / credits.delete (V12-T06, 03 §3 `credits`). No event: the ledger is read on demand.
export const CreditsUpsertPayloadSchema = z.strictObject({ entry: CreditEntryInputSchema });
export const CreditsUpsertResultSchema = z.strictObject({ id: z.string() });
export const CreditsDeletePayloadSchema = z.strictObject({ id: z.string().min(1) });
export const CreditsDeleteResultSchema = z.strictObject({ id: z.string() });

declare module "./map" {
  interface CommandMap {
    "credits.upsert": { payload: z.input<typeof CreditsUpsertPayloadSchema>; result: z.output<typeof CreditsUpsertResultSchema> };
    "credits.delete": { payload: z.input<typeof CreditsDeletePayloadSchema>; result: z.output<typeof CreditsDeleteResultSchema> };
  }
}

defineCommandSchemas({
  "credits.upsert": { payload: CreditsUpsertPayloadSchema, result: CreditsUpsertResultSchema },
  "credits.delete": { payload: CreditsDeletePayloadSchema, result: CreditsDeleteResultSchema },
});
