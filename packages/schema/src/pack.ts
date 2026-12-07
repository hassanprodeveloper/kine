// scene.packPreview (V8-T09, DL-119): how a scene's shots would pack into generations, and what that saves. Read-only.
import * as z from "zod";
import { UlidSchema } from "./ids";
import { QuoteSchema } from "./quote";
import { defineQuerySchemas } from "./queries/map";

export const PackFlagSchema = z.enum(["fixed", "too_long", "too_short", "duration_not_allowed"]);
export type PackFlag = z.infer<typeof PackFlagSchema>;

export const PackGroupSchema = z.strictObject({
  shotIds: z.array(z.string()).min(1),
  durationSec: z.number(),
  cuts: z.number().int(),
  modelId: z.string(),
  flags: z.array(PackFlagSchema),
});
export type PackGroup = z.infer<typeof PackGroupSchema>;

export const ScenePackPreviewPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const ScenePackPreviewResultSchema = z.strictObject({
  groups: z.array(PackGroupSchema),
  current: QuoteSchema,
  packed: QuoteSchema,
  changed: z.boolean(),
});

declare module "./queries/map" {
  interface QueryMap {
    "scene.packPreview": { payload: z.input<typeof ScenePackPreviewPayloadSchema>; result: z.output<typeof ScenePackPreviewResultSchema> };
  }
}

defineQuerySchemas({
  "scene.packPreview": { payload: ScenePackPreviewPayloadSchema, result: ScenePackPreviewResultSchema },
});
