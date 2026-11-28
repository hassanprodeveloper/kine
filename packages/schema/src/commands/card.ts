import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/** `card.generate` (03 §3): n variants = n takes (DL-16); the model's `variants.max` is enforced by the engine. */
export const CardGeneratePayloadSchema = z.strictObject({
  cardId: UlidSchema,
  variants: z.number().int().min(1).optional(),
});
export const CardGenerateResultSchema = z.strictObject({ takeIds: z.array(UlidSchema) });

declare module "./map" {
  interface CommandMap {
    "card.generate": {
      payload: z.input<typeof CardGeneratePayloadSchema>;
      result: z.output<typeof CardGenerateResultSchema>;
    };
  }
}

defineCommandSchemas({
  "card.generate": { payload: CardGeneratePayloadSchema, result: CardGenerateResultSchema },
});
