import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// Scene commands (03 §3 `scene`; 04 §7 Scenes list lock). Positions are named by a neighbour, never an index:
// `after` = the scene the row goes behind, `null` = the front; omitted on create = the end. The engine computes the
// one fractional `order_key` (02 §1), so a move or an insert writes one row.
const NullableText = z.string().nullable();
const EstDurationSchema = z.number().int().nonnegative().nullable();

export const SceneCreatePayloadSchema = z.strictObject({
  after: UlidSchema.nullable().optional(),
  slugline: NullableText.optional(),
  summary: NullableText.optional(),
  estDurationSec: EstDurationSchema.optional(),
});
export const SceneCreateResultSchema = z.strictObject({ id: UlidSchema });

/** Only the fields present change; `null` (or blank text) marks the field missing again. */
export const SceneUpdatePayloadSchema = z.strictObject({
  id: UlidSchema,
  slugline: NullableText.optional(),
  summary: NullableText.optional(),
  estDurationSec: EstDurationSchema.optional(),
});
export const SceneUpdateResultSchema = z.strictObject({ id: UlidSchema });

export const SceneDeletePayloadSchema = z.strictObject({ id: UlidSchema });
export const SceneDeleteResultSchema = z.strictObject({ id: UlidSchema });

export const SceneReorderPayloadSchema = z.strictObject({ id: UlidSchema, after: UlidSchema.nullable() });
export const SceneReorderResultSchema = z.strictObject({ id: UlidSchema, orderKey: z.string() });

/** `scenes.approve {id}`: `id` is the scenes node. */
export const ScenesApprovePayloadSchema = z.strictObject({ id: UlidSchema });
export const ScenesApproveResultSchema = z.strictObject({ id: UlidSchema, existing: z.boolean() });

/** `scene.approve {sceneId}` (W19): irreversible, starts nothing. A repeat answers `already_approved` and changes nothing. */
export const SceneApprovePayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneApproveResultSchema = z.strictObject({ id: UlidSchema, outcome: z.enum(["approved", "already_approved"]) });

/** `scene.createVideos {sceneId}` (03 §3): node-first, one `shots:<sceneId>` node per scene; a repeat answers `existing: true`. */
export const SceneCreateVideosPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneCreateVideosResultSchema = z.strictObject({ shotsNodeId: UlidSchema, existing: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "scene.create": { payload: z.input<typeof SceneCreatePayloadSchema>; result: z.output<typeof SceneCreateResultSchema> };
    "scene.update": { payload: z.input<typeof SceneUpdatePayloadSchema>; result: z.output<typeof SceneUpdateResultSchema> };
    "scene.delete": { payload: z.input<typeof SceneDeletePayloadSchema>; result: z.output<typeof SceneDeleteResultSchema> };
    "scene.reorder": { payload: z.input<typeof SceneReorderPayloadSchema>; result: z.output<typeof SceneReorderResultSchema> };
    "scene.createVideos": { payload: z.input<typeof SceneCreateVideosPayloadSchema>; result: z.output<typeof SceneCreateVideosResultSchema> };
    "scene.approve": { payload: z.input<typeof SceneApprovePayloadSchema>; result: z.output<typeof SceneApproveResultSchema> };
    "scenes.approve": { payload: z.input<typeof ScenesApprovePayloadSchema>; result: z.output<typeof ScenesApproveResultSchema> };
  }
}

defineCommandSchemas({
  "scene.create": { payload: SceneCreatePayloadSchema, result: SceneCreateResultSchema },
  "scene.update": { payload: SceneUpdatePayloadSchema, result: SceneUpdateResultSchema },
  "scene.delete": { payload: SceneDeletePayloadSchema, result: SceneDeleteResultSchema },
  "scene.reorder": { payload: SceneReorderPayloadSchema, result: SceneReorderResultSchema },
  "scene.createVideos": { payload: SceneCreateVideosPayloadSchema, result: SceneCreateVideosResultSchema },
  "scene.approve": { payload: SceneApprovePayloadSchema, result: SceneApproveResultSchema },
  "scenes.approve": { payload: ScenesApprovePayloadSchema, result: ScenesApproveResultSchema },
});
