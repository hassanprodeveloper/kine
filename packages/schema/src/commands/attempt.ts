import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/**
 * `attempt.retry` (03 §3, 04 §3): `{asIs:true}` makes attempt n+1 on the same take. `{changes}` (a new take with edits) is
 * accepted by the schema but rejected `invalid_request` by the engine; changes route to `take.revise` (DL-99, S20).
 */
export const AttemptRetryPayloadSchema = z.strictObject({
  attemptId: UlidSchema,
  asIs: z.boolean().optional(),
  changes: z.record(z.string(), z.unknown()).optional(),
});
export const AttemptRetryResultSchema = z.strictObject({ attemptId: UlidSchema, takeId: UlidSchema });

/** `attempt.confirmUnknown` (03 §3, 07 "Unknown submits"): `match` needs the provider job id the user typed or picked; `check` reconciles against the provider list (07). */
export const AttemptConfirmUnknownPayloadSchema = z.strictObject({
  attemptId: UlidSchema,
  action: z.enum(["match", "resubmit", "abandon", "check"]),
  providerJobId: z.string().min(1).max(200).optional(),
});
export const AttemptConfirmUnknownResultSchema = z.strictObject({
  attemptId: UlidSchema,
  state: z.enum(["generating", "waiting", "failed", "unknown"]),
  /** Only for `action: 'check'` (V13-T09): `matched` leaves the attempt `generating`; the others leave it `unknown`. */
  result: z.enum(["matched", "none", "ambiguous"]).optional(),
  candidates: z.array(z.strictObject({ providerJobId: z.string(), createdAt: z.number().optional() })).optional(),
});

declare module "./map" {
  interface CommandMap {
    "attempt.retry": {
      payload: z.input<typeof AttemptRetryPayloadSchema>;
      result: z.output<typeof AttemptRetryResultSchema>;
    };
    "attempt.confirmUnknown": {
      payload: z.input<typeof AttemptConfirmUnknownPayloadSchema>;
      result: z.output<typeof AttemptConfirmUnknownResultSchema>;
    };
  }
}

defineCommandSchemas({
  "attempt.retry": { payload: AttemptRetryPayloadSchema, result: AttemptRetryResultSchema },
  "attempt.confirmUnknown": { payload: AttemptConfirmUnknownPayloadSchema, result: AttemptConfirmUnknownResultSchema },
});
