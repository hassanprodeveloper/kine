// credits.ledger (V12-T06): stored entries plus derived rows and red-line flags. Read-only.
import * as z from "zod";
import { CreditsLedgerSchema } from "../credits";
import { defineQuerySchemas } from "./map";

export const CreditsLedgerPayloadSchema = z.strictObject({});
export const CreditsLedgerResultSchema = CreditsLedgerSchema;

declare module "./map" {
  interface QueryMap {
    "credits.ledger": { payload: z.input<typeof CreditsLedgerPayloadSchema>; result: z.output<typeof CreditsLedgerResultSchema> };
  }
}

defineQuerySchemas({
  "credits.ledger": { payload: CreditsLedgerPayloadSchema, result: CreditsLedgerResultSchema },
});
