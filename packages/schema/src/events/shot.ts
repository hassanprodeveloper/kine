import * as z from "zod";
import { defineEventSchemas } from "./map";

export const SHOT_STATES = [
  "draft_spec",
  "ready_to_generate",
  "generating",
  "in_review",
  "final_pending",
  "approved",
  "blocked",
] as const;

/** 02 §3 shot row fields (changed only); `*_json` columns are carried parsed. */
export const ShotUpsertedSchema = z.strictObject({
  scene_id: z.string().optional(),
  order_key: z.string().optional(),
  folder_name: z.string().optional(),
  duration_sec: z.number().optional(),
  model_id: z.string().nullable().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  spec: z.record(z.string(), z.unknown()).optional(),
  prompt_override: z.string().nullable().optional(),
  chain_prev: z.boolean().optional(),
  stale_chain_at: z.number().nullable().optional(),
  status: z.enum(SHOT_STATES).optional(),
  approved_at: z.number().nullable().optional(),
});

declare module "./map" {
  interface EventMap {
    "shot.upserted": z.infer<typeof ShotUpsertedSchema>;
  }
}
defineEventSchemas({ "shot.upserted": ShotUpsertedSchema });
