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

export const ProviderTestKeyPayloadSchema = z.strictObject({ provider: z.string().min(1) });
export const ProviderTestKeyResultSchema = z.strictObject({ status: CredentialStatusSchema, testedAt: z.number() });

export const ProviderRemoveKeyPayloadSchema = z.strictObject({ provider: z.string().min(1), kind: SecretKindSchema });
export const ProviderRemoveKeyResultSchema = z.strictObject({});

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
    "provider.removeKey": {
      payload: z.input<typeof ProviderRemoveKeyPayloadSchema>;
      result: z.output<typeof ProviderRemoveKeyResultSchema>;
    };
  }
}

defineCommandSchemas({
  "provider.saveKey": { payload: ProviderSaveKeyPayloadSchema, result: ProviderSaveKeyResultSchema },
  "provider.testKey": { payload: ProviderTestKeyPayloadSchema, result: ProviderTestKeyResultSchema },
  "provider.removeKey": { payload: ProviderRemoveKeyPayloadSchema, result: ProviderRemoveKeyResultSchema },
});
