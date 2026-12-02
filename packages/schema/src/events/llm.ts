import * as z from "zod";
import { KineErrorSchema } from "../errors";
import { defineEventSchemas } from "./map";

/** 03 §2: step, status, error. */
export const LlmRunUpdatedSchema = z.strictObject({
  node_id: z.string().optional(),
  step: z.string().optional(),
  backend: z.string().optional(),
  status: z.string().optional(),
  error: KineErrorSchema.nullable().optional(),
  started_at: z.number().optional(),
  finished_at: z.number().nullable().optional(),
});

export const LLM_AUTH_METHODS = ["none", "claude.ai", "oauth_token", "api_key", "api_key_helper", "third_party"] as const;
export const LLM_AUTH_STATES = ["signed_in", "signed_out", "limited", "not_required"] as const;

/** 03 §2 `llm.status` (app): backend, installed, version, compatibility, missingFlags, auth, authMethod, resetAt, isDefault (08 §1). */
export const LlmStatusSchema = z.strictObject({
  backend: z.string(),
  installed: z.boolean(),
  version: z.string().nullable().optional(),
  compatibility: z.enum(["ok", "outdated"]).optional(),
  missingFlags: z.array(z.string()).optional(),
  auth: z.enum(LLM_AUTH_STATES).optional(),
  authMethod: z.enum(LLM_AUTH_METHODS).nullable().optional(),
  resetAt: z.number().nullable().optional(),
  /** CLI-reported login expiry, epoch ms (Q-1-80). */
  loginExpiresAt: z.number().optional(),
  /** Login expires in under 10 days (08 §2; Q-1-80). */
  loginExpiresSoon: z.boolean().optional(),
  isDefault: z.boolean().optional(),
});
export type LlmStatusEvent = z.infer<typeof LlmStatusSchema>;

/** DL-81: vendor-neutral usage windows a backend reports (percent 0-100, reset epoch ms). */
export const LlmUsageWindowSchema = z.strictObject({
  id: z.enum(["session", "weekly"]),
  usedPercent: z.number().min(0).max(100),
  resetsAt: z.number().nullable(),
  status: z.enum(["allowed", "warning", "rejected"]),
});
export const LlmUsageLimitsSchema = z.strictObject({
  backend: z.string(),
  observedAt: z.number(),
  windows: z.array(LlmUsageWindowSchema),
});
export type LlmUsageLimits = z.infer<typeof LlmUsageLimitsSchema>;

declare module "./map" {
  interface EventMap {
    "llm.run.updated": z.infer<typeof LlmRunUpdatedSchema>;
    "llm.status": z.infer<typeof LlmStatusSchema>;
    "llm.usageLimits": LlmUsageLimits;
  }
}
defineEventSchemas({ "llm.run.updated": LlmRunUpdatedSchema, "llm.status": LlmStatusSchema, "llm.usageLimits": LlmUsageLimitsSchema });
