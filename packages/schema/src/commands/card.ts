import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/** `card.generate` (03 §3): n variants = n takes (DL-16); the model's `variants.max` is enforced by the engine. */
export const CardGeneratePayloadSchema = z.strictObject({
  cardId: UlidSchema,
  variants: z.number().int().min(1).optional(),
  /** V2-T07: spend again even when a live take of the same intent exists. */
  force: z.boolean().optional(),
  /** V4-T08: overrides the project's "Draft first" default for this call. */
  draft: z.boolean().optional(),
});
export const CardGenerateResultSchema = z.strictObject({ takeIds: z.array(UlidSchema), deduped: z.literal(true).optional() });

/** `card.createKeyframe` (V14-T01, U2): the shot's optional start or end keyframe card; a repeat answers `created: false`. */
export const CardCreateKeyframePayloadSchema = z.strictObject({ shotId: UlidSchema, which: z.enum(["start", "end"]) });
export const CardCreateKeyframeResultSchema = z.strictObject({ cardId: UlidSchema, created: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "card.createKeyframe": {
      payload: z.input<typeof CardCreateKeyframePayloadSchema>;
      result: z.output<typeof CardCreateKeyframeResultSchema>;
    };
    "card.generate": {
      payload: z.input<typeof CardGeneratePayloadSchema>;
      result: z.output<typeof CardGenerateResultSchema>;
    };
  }
}

defineCommandSchemas({
  "card.createKeyframe": { payload: CardCreateKeyframePayloadSchema, result: CardCreateKeyframeResultSchema },
  "card.generate": { payload: CardGeneratePayloadSchema, result: CardGenerateResultSchema },
});
