import * as z from "zod";
import { UlidSchema } from "../ids";
import { PreflightIssueSchema } from "../preflight";
import { defineCommandSchemas } from "./map";

// Shot commands (03 §3 `shot`). Thin path (Q-1-19): the manual prompt is `shot.prompt_override`; the duration is
// checked against the shot's model manifest by the engine.
const PromptSchema = z.string().trim().min(1);
const DurationSchema = z.number().positive();

export const ShotCreatePayloadSchema = z.strictObject({ sceneId: UlidSchema, prompt: PromptSchema, durationSec: DurationSchema });
export const ShotCreateResultSchema = z.strictObject({ shotId: UlidSchema, nodeId: UlidSchema, cardId: UlidSchema });

/** Only the fields present change. */
export const ShotUpdatePayloadSchema = z.strictObject({
  shotId: UlidSchema,
  prompt: PromptSchema.optional(),
  durationSec: DurationSchema.optional(),
});
export const ShotUpdateResultSchema = z.strictObject({ shotId: UlidSchema });

/** `shot.setLook` (03 §3, Q-2-21): `lookId: null` removes the subject's look for the shot. */
export const ShotSetLookPayloadSchema = z.strictObject({ shotId: UlidSchema, subjectId: UlidSchema, lookId: UlidSchema.nullable() });
export const ShotSetLookResultSchema = z.strictObject({ shotId: UlidSchema, subjectId: UlidSchema, lookId: UlidSchema.nullable() });

/** `shot.preflight` (03 §3, Q-2-49): the rule findings, free of cost. */
export const ShotPreflightPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotPreflightResultSchema = z.strictObject({ issues: z.array(PreflightIssueSchema) });

declare module "./map" {
  interface CommandMap {
    "shot.create": { payload: z.input<typeof ShotCreatePayloadSchema>; result: z.output<typeof ShotCreateResultSchema> };
    "shot.update": { payload: z.input<typeof ShotUpdatePayloadSchema>; result: z.output<typeof ShotUpdateResultSchema> };
    "shot.setLook": { payload: z.input<typeof ShotSetLookPayloadSchema>; result: z.output<typeof ShotSetLookResultSchema> };
    "shot.preflight": { payload: z.input<typeof ShotPreflightPayloadSchema>; result: z.output<typeof ShotPreflightResultSchema> };
  }
}

defineCommandSchemas({
  "shot.create": { payload: ShotCreatePayloadSchema, result: ShotCreateResultSchema },
  "shot.update": { payload: ShotUpdatePayloadSchema, result: ShotUpdateResultSchema },
  "shot.setLook": { payload: ShotSetLookPayloadSchema, result: ShotSetLookResultSchema },
  "shot.preflight": { payload: ShotPreflightPayloadSchema, result: ShotPreflightResultSchema },
});
