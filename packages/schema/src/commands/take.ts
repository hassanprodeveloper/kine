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

/**
 * `take.finalize` (03 §3, W25, A-8): generates the final take of an approved shot whose selected take is a ready draft. The
 * final take is a new take (`kind='final'`, `parent_take_id` = the draft); when it is ready it becomes the selected take and
 * the shot stays approved. `resolution` defaults to the manifest's first final resolution. A repeat while a final take exists
 * answers `already_finalizing` with that take.
 */
export const TakeFinalizePayloadSchema = z.strictObject({ takeId: UlidSchema, resolution: z.string().min(1).optional() });
export const TakeFinalizeResultSchema = z.strictObject({
  takeId: UlidSchema,
  draftTakeId: UlidSchema,
  cardId: UlidSchema,
  outcome: z.enum(["submitted", "already_finalizing"]),
});

declare module "./map" {
  interface CommandMap {
    "take.approve": { payload: z.input<typeof TakeApprovePayloadSchema>; result: z.output<typeof TakeApproveResultSchema> };
    "take.finalize": { payload: z.input<typeof TakeFinalizePayloadSchema>; result: z.output<typeof TakeFinalizeResultSchema> };
  }
}

defineCommandSchemas({
  "take.approve": { payload: TakeApprovePayloadSchema, result: TakeApproveResultSchema },
  "take.finalize": { payload: TakeFinalizePayloadSchema, result: TakeFinalizeResultSchema },
});
