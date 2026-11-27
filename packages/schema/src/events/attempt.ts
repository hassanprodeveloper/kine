import * as z from "zod";
import { KineErrorSchema } from "../errors";
import { defineEventSchemas } from "./map";

export const ATTEMPT_STATES = [
  "waiting",
  "submitting",
  "generating",
  "downloading",
  "ready",
  "failed",
  "paused",
  "unknown",
  "cancelled",
  "lost",
] as const;
export const PAUSE_REASONS = ["offline", "provider_paused", "disk_full", "blocked_chain", "limiter"] as const;

/** 03 §2: state, pause_reason, error (normalized), submitted_at, finished_at. */
export const AttemptUpdatedSchema = z.strictObject({
  take_id: z.string().optional(),
  number: z.number().int().optional(),
  trigger: z.enum(["user", "auto_retry", "resume"]).optional(),
  state: z.enum(ATTEMPT_STATES).optional(),
  pause_reason: z.enum(PAUSE_REASONS).nullable().optional(),
  error: KineErrorSchema.nullable().optional(),
  auto_retry_count: z.number().int().optional(),
  next_retry_at: z.number().nullable().optional(),
  created_at: z.number().optional(),
  submitted_at: z.number().nullable().optional(),
  finished_at: z.number().nullable().optional(),
});

declare module "./map" {
  interface EventMap {
    "attempt.updated": z.infer<typeof AttemptUpdatedSchema>;
  }
}
defineEventSchemas({ "attempt.updated": AttemptUpdatedSchema });
