import * as z from "zod";

// Rights and credits ledger (V12-T06, spec 02 `credit_entry`, 03 `credits.*`).
export const CREDIT_KINDS = ["model", "asset", "music", "voice", "font", "other"] as const;
export const CREDIT_OWNERSHIP = ["user_owned", "third_party", "generated"] as const;
export const CREDIT_FLAG_CODES = ["licence_missing", "not_cleared", "user_owned"] as const;

/** `id` absent = new entry; present = update that stored row. */
export const CreditEntryInputSchema = z.strictObject({
  id: z.string().min(1).optional(),
  kind: z.enum(CREDIT_KINDS),
  name: z.string().min(1).max(200),
  source: z.string().max(300).nullable().default(null),
  licence: z.string().max(300).nullable().default(null),
  ownership: z.enum(CREDIT_OWNERSHIP),
  assetId: z.string().min(1).nullable().default(null),
  modelId: z.string().min(1).nullable().default(null),
  cleared: z.boolean().default(false),
  note: z.string().max(500).nullable().default(null),
});
export type CreditEntryInput = z.input<typeof CreditEntryInputSchema>;

export const CreditLedgerEntrySchema = z.strictObject({
  key: z.string(),
  stored: z.boolean(),
  id: z.string().nullable(),
  kind: z.enum(CREDIT_KINDS),
  name: z.string(),
  source: z.string().nullable(),
  licence: z.string().nullable(),
  ownership: z.enum(CREDIT_OWNERSHIP),
  assetId: z.string().nullable(),
  modelId: z.string().nullable(),
  cleared: z.boolean(),
  note: z.string().nullable(),
});
export const CreditFlagSchema = z.strictObject({ code: z.enum(CREDIT_FLAG_CODES), key: z.string(), message: z.string() });
export const CreditsLedgerSchema = z.strictObject({ entries: z.array(CreditLedgerEntrySchema), flags: z.array(CreditFlagSchema) });
export type CreditsLedger = z.output<typeof CreditsLedgerSchema>;

// Deliverable manifest (V11-T03, spec 10 §7): the ledger plus the shots that use each model, written to `deliverable/manifest.json`.
export const DeliverableEntrySchema = z.strictObject({
  kind: z.enum(CREDIT_KINDS),
  name: z.string(),
  source: z.string().nullable(),
  licence: z.string().nullable(),
  ownership: z.enum(CREDIT_OWNERSHIP),
  cleared: z.boolean(),
  note: z.string().nullable(),
  usedBy: z.array(z.string()),
});
export const DeliverableManifestSchema = z.strictObject({
  version: z.literal(1),
  film: z.string(),
  writtenAt: z.number().int(),
  entries: z.array(DeliverableEntrySchema),
  flags: z.array(CreditFlagSchema),
});
export type DeliverableManifest = z.output<typeof DeliverableManifestSchema>;
