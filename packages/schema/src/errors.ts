import * as z from "zod";

/** docs/spec/09-offline-errors.md § Error taxonomy. */
export const ERROR_CODES = [
  "network_unreachable",
  "timeout",
  "rate_limited",
  "quota_exhausted",
  "auth_invalid",
  "permission_denied",
  "model_not_enabled",
  "model_unavailable",
  "content_rejected",
  "real_person_detected",
  "invalid_request",
  "provider_error",
  "provider_overloaded",
  "submit_unconfirmed",
  "result_expired",
  "download_failed",
  "disk_full",
  "export_destination_missing",
  "export_destination_unwritable",
  "llm_not_installed",
  "llm_signed_out",
  "llm_limit",
  "llm_invalid_output",
  "llm_failed",
  "llm_capability_missing",
  "llm_credit",
  "llm_timeout",
  "llm_incompatible",
  "locked",
  "preflight_failed",
  "dependency_blocked",
  "internal",
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

/** 03-api-contract §8. */
export const KineErrorSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  retryable: z.boolean(),
  scope: z.enum(["card", "provider", "llm", "app"]).optional(),
  provider: z.string().optional(),
  providerCode: z.string().optional(),
  providerMessage: z.string().optional(),
  attempt: z.number().optional(),
  at: z.number(),
});
export type KineError = z.infer<typeof KineErrorSchema>;
