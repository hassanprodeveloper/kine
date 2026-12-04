import { TakeEndStateSchema } from "../end-state";
import * as z from "zod";
import { KineErrorSchema } from "../errors";
import { ATTEMPT_STATES } from "../events/attempt";
import { UlidSchema } from "../ids";
import { ReviewRecordSchema } from "../review";
import { defineQuerySchemas } from "./map";

// `take.detail {takeId}` (03 §4, 13 §6): everything the detail overlay shows, from project.db only. The renderer never
// gets a URL, an absolute path or a key: media is addressed by asset id (`app-media://`), the file location is a display path.
export const TakeDetailPayloadSchema = z.strictObject({ takeId: UlidSchema });

export const TakeDetailAttemptSchema = z.strictObject({
  id: z.string(),
  number: z.number().int(),
  trigger: z.enum(["user", "auto_retry", "resume"]),
  state: z.enum(ATTEMPT_STATES),
  /** Normalized error of a failed / unknown attempt (code, message, time). */
  error: KineErrorSchema.nullable(),
  createdAt: z.number(),
  submittedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  /** The provider's id for this attempt's job; null until the submit is confirmed. */
  providerJobId: z.string().nullable(),
});

// Not in the thin path yet (03:110): `skillUses` (slice 7, with the skills tables), `contentRewrite` (the latest `content.rewrite`
// proposal) and the Claude draft review result (slice 3+). Each joins this object as a new optional key next to `usage`.
export const TakeDetailResultSchema = z.strictObject({
  take: z.strictObject({
    id: z.string(),
    cardId: z.string(),
    number: z.number().int(),
    kind: z.enum(["draft", "final", "standard"]),
    modelId: z.string().nullable(),
    provider: z.string().nullable(),
    status: z.enum(ATTEMPT_STATES),
    createdAt: z.number(),
    finishedAt: z.number().nullable(),
    approvedAt: z.number().nullable(),
  }),
  /** The request snapshot taken at generate time (final prompt, duration, settings); no file path. */
  request: z.strictObject({
    prompt: z.string(),
    durationSec: z.number().nullable(),
    /** Only the model manifest's own param keys, primitive values only (01 §1). */
    settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  }),
  /** The take's output asset, null until it is ready. `hasProxy`: a proxy variant exists (otherwise the original plays). */
  media: z
    .strictObject({
      assetId: z.string(),
      kind: z.enum(["image", "video", "audio", "text"]),
      hasProxy: z.boolean(),
    })
    .nullable(),
  /** Provider-reported usage units, only when returned (DL-17). */
  usage: z.record(z.string(), z.number()).nullable(),
  /** `<project name>/<project-relative path>`: for display only. */
  file: z.strictObject({ displayPath: z.string() }).nullable(),
  attempts: z.array(TakeDetailAttemptSchema),
  /** V14-T08, 04 §6: a native draft's `job.provider_expires_at` (14 days); null for other takes. Finalize is refused from here on. */
  expiresAt: z.number().nullable().optional(),
  /** True from day 12 after the draft was created (and after it has expired). */
  expiryWarning: z.boolean().optional(),
  /** DL-100: the lessons the run that wrote this take's prompt was given (from `llm_run.lessons_json`); empty when none. */
  lessonsUsed: z.array(z.strictObject({ id: z.string(), text: z.string(), scope: z.string() })),
  /** V9-T02: the stored review record (review, QC, fix round); null when all three parts are null. */
  review: ReviewRecordSchema.nullable().optional(),
  /** DL-V8-T08: the take's end state; null when unset. */
  endState: TakeEndStateSchema.nullable().optional(),
});
export type TakeDetailResult = z.output<typeof TakeDetailResultSchema>;
export type TakeDetailAttempt = z.output<typeof TakeDetailAttemptSchema>;

declare module "./map" {
  interface QueryMap {
    "take.detail": {
      payload: z.input<typeof TakeDetailPayloadSchema>;
      result: z.output<typeof TakeDetailResultSchema>;
    };
  }
}

defineQuerySchemas({
  "take.detail": { payload: TakeDetailPayloadSchema, result: TakeDetailResultSchema },
});
