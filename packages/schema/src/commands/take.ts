import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/**
 * `take.approve` (03 §3, W24): selects the take on its card and approves the shot (`selected_take_id`, `shot.approved_at`,
 * `shot.status = 'approved'`). It starts no job, attempt or take (C13). A repeat answers `already_approved`.
 */
export const TakeApprovePayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeApproveResultSchema = z.strictObject({
  takeId: UlidSchema,
  cardId: UlidSchema,
  outcome: z.enum(["approved", "already_approved"]),
});

declare module "./map" {
  interface CommandMap {
    "take.approve": { payload: z.input<typeof TakeApprovePayloadSchema>; result: z.output<typeof TakeApproveResultSchema> };
  }
}

defineCommandSchemas({
  "take.approve": { payload: TakeApprovePayloadSchema, result: TakeApproveResultSchema },
});
