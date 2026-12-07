import * as z from "zod";
import { defineCommandSchemas } from "./map";

/** Slice-1 provider commands (03 §3, Q-1-28). The key travels only inside `provider.saveKey`'s payload. */
export const SecretKindSchema = z.enum(["api_key", "access_key", "secret_key"]);
export const CredentialStatusSchema = z.enum(["untested", "valid", "invalid", "quota"]);

export const ProviderSaveKeyPayloadSchema = z.strictObject({
  provider: z.string().min(1),
  kind: SecretKindSchema,
  value: z.string().min(1),
});
/** Never echoes the key: `last4` only, null for keys shorter than 12 characters (Q-1-76). */
export const ProviderSaveKeyResultSchema = z.strictObject({ last4: z.string().nullable(), status: z.literal("untested") });

/** `kind` omitted = `api_key` (slice-1 callers unchanged); `access_key` tests the AK/SK pair against the asset-library control plane (Q-2-53). */
export const ProviderTestKeyPayloadSchema = z.strictObject({
  provider: z.string().min(1),
  kind: z.enum(["api_key", "access_key"]).optional(),
});
/** S6-T05 (PV6, O6): while offline a key test does not run and changes nothing. "Never a failure." */
export const ProviderPausedOfflineSchema = z.strictObject({ paused: z.literal("offline") });

/** `reason` (access_key tests only, Q-2-70): 401 -> `auth_invalid`, 403 -> `permission_denied` (09 §9). */
export const ProviderTestKeyResultSchema = z.union([
  z.strictObject({
    status: CredentialStatusSchema,
    testedAt: z.number(),
    reason: z.enum(["auth_invalid", "permission_denied"]).optional(),
  }),
  ProviderPausedOfflineSchema,
]);

/** S6-T04: tests the pasted key before saving it; saved only when `valid` or `quota`. The key is in the payload only. */
export const ProviderTestAndSavePayloadSchema = z.strictObject({ provider: z.string().min(1), value: z.string().min(1) });
export const ProviderTestAndSaveResultSchema = z.union([
  z.strictObject({
    status: z.enum(["valid", "quota"]),
    last4: z.string().nullable(),
    testedAt: z.number(),
  }),
  ProviderPausedOfflineSchema,
]);

/** S6-T05 (PV4): re-tests the saved key; valid releases that provider's waiting attempts. Invalid or quota keeps the pause. */
export const ProviderResumePayloadSchema = z.strictObject({ provider: z.string().min(1) });
export const ProviderResumeResultSchema = z.union([
  z.strictObject({ status: CredentialStatusSchema, testedAt: z.number(), released: z.number().int().nonnegative() }),
  ProviderPausedOfflineSchema,
]);

export const ProviderRemoveKeyPayloadSchema = z.strictObject({ provider: z.string().min(1), kind: SecretKindSchema });
export const ProviderRemoveKeyResultSchema = z.strictObject({});

/** V14-T09 (PL-22, DL-08): per-family concurrency and account tier. Above a non-null manifest maximum → `invalid_request`. */
export const ProviderUpdateSettingsPayloadSchema = z.strictObject({
  provider: z.string().min(1),
  family: z.string().min(1),
  concurrency: z.number().int().positive().optional(),
  accountTier: z.string().min(1).nullable().optional(),
  enabled: z.boolean().optional(),
});
export const ProviderUpdateSettingsResultSchema = z.strictObject({});

declare module "./map" {
  interface CommandMap {
    "provider.saveKey": {
      payload: z.input<typeof ProviderSaveKeyPayloadSchema>;
      result: z.output<typeof ProviderSaveKeyResultSchema>;
    };
    "provider.testKey": {
      payload: z.input<typeof ProviderTestKeyPayloadSchema>;
      result: z.output<typeof ProviderTestKeyResultSchema>;
    };
    "provider.testAndSave": {
      payload: z.input<typeof ProviderTestAndSavePayloadSchema>;
      result: z.output<typeof ProviderTestAndSaveResultSchema>;
    };
    "provider.resume": {
      payload: z.input<typeof ProviderResumePayloadSchema>;
      result: z.output<typeof ProviderResumeResultSchema>;
    };
    "provider.updateSettings": {
      payload: z.input<typeof ProviderUpdateSettingsPayloadSchema>;
      result: z.output<typeof ProviderUpdateSettingsResultSchema>;
    };
    "provider.removeKey": {
      payload: z.input<typeof ProviderRemoveKeyPayloadSchema>;
      result: z.output<typeof ProviderRemoveKeyResultSchema>;
    };
  }
}

defineCommandSchemas({
  "provider.saveKey": { payload: ProviderSaveKeyPayloadSchema, result: ProviderSaveKeyResultSchema },
  "provider.testKey": { payload: ProviderTestKeyPayloadSchema, result: ProviderTestKeyResultSchema },
  "provider.testAndSave": { payload: ProviderTestAndSavePayloadSchema, result: ProviderTestAndSaveResultSchema },
  "provider.resume": { payload: ProviderResumePayloadSchema, result: ProviderResumeResultSchema },
  "provider.updateSettings": { payload: ProviderUpdateSettingsPayloadSchema, result: ProviderUpdateSettingsResultSchema },
  "provider.removeKey": { payload: ProviderRemoveKeyPayloadSchema, result: ProviderRemoveKeyResultSchema },
});
