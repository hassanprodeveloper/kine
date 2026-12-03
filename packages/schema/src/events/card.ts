import * as z from "zod";
import { defineEventSchemas } from "./map";

/** 03 §2: selected/current take, take_count. */
export const CardUpsertedSchema = z.strictObject({
  node_id: z.string().optional(),
  kind: z.enum(["sheet", "sheet_companion", "keyframe_start", "keyframe_end", "shot_video", "studio"]).optional(),
  look_id: z.string().nullable().optional(),
  shot_id: z.string().nullable().optional(),
  selected_take_id: z.string().nullable().optional(),
  current_take_id: z.string().nullable().optional(),
  take_count: z.number().int().optional(),
});

declare module "./map" {
  interface EventMap {
    "card.upserted": z.infer<typeof CardUpsertedSchema>;
  }
}
defineEventSchemas({ "card.upserted": CardUpsertedSchema });
