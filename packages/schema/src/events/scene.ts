import * as z from "zod";
import { defineEventSchemas } from "./map";

/** 02 §3 scene row fields (changed only). */
export const SceneUpsertedSchema = z.strictObject({
  order_key: z.string().optional(),
  sequence_id: z.string().optional(),
  folder_name: z.string().optional(),
  slugline: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  location_subject_id: z.string().nullable().optional(),
  est_duration_sec: z.number().nullable().optional(),
  style_override: z.record(z.string(), z.unknown()).nullable().optional(),
  approved_at: z.number().nullable().optional(),
  shots_node_id: z.string().nullable().optional(),
});

export const SceneRemovedSchema = z.strictObject({});

export const SceneReorderedSchema = z.strictObject({ order_key: z.string() });

/** DL-107: an approved scene was reopened; `invalidatedCount` stage records became `needs_review`. */
export const SceneReopenedSchema = z.strictObject({ projectId: z.string(), sceneId: z.string(), invalidatedCount: z.number().int().nonnegative(), reason: z.string().optional() });

declare module "./map" {
  interface EventMap {
    "scene.upserted": z.infer<typeof SceneUpsertedSchema>;
    "scene.removed": z.infer<typeof SceneRemovedSchema>;
    "scene.reordered": z.infer<typeof SceneReorderedSchema>;
    "scene.reopened": z.infer<typeof SceneReopenedSchema>;
  }
}
defineEventSchemas({
  "scene.upserted": SceneUpsertedSchema,
  "scene.removed": SceneRemovedSchema,
  "scene.reordered": SceneReorderedSchema,
  "scene.reopened": SceneReopenedSchema,
});
