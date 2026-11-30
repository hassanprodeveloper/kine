// provider.list (S6-T04; PV1, PV3, PV7). One row per provider that has a key test. A row carries `last4`
// and a status only: the key never leaves the vault (Q-1-28, S6 rule 2).
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const ProviderStateSchema = z.enum(["connected", "paused", "rejected", "not_connected"]);

export const ProviderListPayloadSchema = z.strictObject({});
export const ProviderListRowSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  /** The provider's manifest display names joined by ", " (U47). */
  modelSummary: z.string(),
  state: ProviderStateSchema,
  reason: z.enum(["quota_exhausted", "auth_invalid"]).nullable(),
  last4: z.string().nullable(),
  testedAt: z.number().nullable(),
  /** Attempts with `pause_reason = 'provider_paused'` (0 until S6-T05). */
  waitingJobs: z.number().int().nonnegative(),
  /** Attempts in `submitting`, `generating` or `downloading` (U40). */
  running: z.number().int().nonnegative(),
  /** `null` unless an adapter reports it (PV5, U39). */
  spend: z.number().nullable(),
});
export const ProviderListResultSchema = z.strictObject({ providers: z.array(ProviderListRowSchema) });

declare module "./map" {
  interface QueryMap {
    "provider.list": {
      payload: z.input<typeof ProviderListPayloadSchema>;
      result: z.output<typeof ProviderListResultSchema>;
    };
  }
}

defineQuerySchemas({
  "provider.list": { payload: ProviderListPayloadSchema, result: ProviderListResultSchema },
});
