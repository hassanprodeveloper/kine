import * as z from "zod";
import { SHOT_STATES } from "../events/shot";
import { ATTEMPT_STATES, PAUSE_REASONS } from "../events/attempt";

// Row shapes of a scene's shots and their cards, takes and attempts, as the event patches build them (so the renderer
// merges both the same way); the project snapshot sections use them (S2-T04d, W22). Takes come without `request_json`.
export const ShotSnapshotSchema = z.strictObject({
  id: z.string(),
  scene_id: z.string(),
  order_key: z.string(),
  folder_name: z.string(),
  duration_sec: z.number(),
  model_id: z.string().nullable(),
  settings: z.record(z.string(), z.unknown()),
  spec: z.record(z.string(), z.unknown()),
  prompt_override: z.string().nullable(),
  chain_prev: z.boolean(),
  stale_chain_at: z.number().nullable(),
  status: z.enum(SHOT_STATES),
  approved_at: z.number().nullable(),
});
export const CardSnapshotSchema = z.strictObject({
  id: z.string(),
  node_id: z.string(),
  kind: z.enum(["sheet", "keyframe_start", "keyframe_end", "shot_video"]),
  look_id: z.string().nullable(),
  shot_id: z.string().nullable(),
  selected_take_id: z.string().nullable(),
  current_take_id: z.string().nullable(),
  take_count: z.number().int(),
});
export const TakeSnapshotSchema = z.strictObject({
  id: z.string(),
  card_id: z.string(),
  number: z.number().int(),
  variant_index: z.number().int(),
  kind: z.enum(["draft", "final", "standard"]),
  parent_take_id: z.string().nullable(),
  model_id: z.string().nullable(),
  provider: z.string().nullable(),
  status: z.enum(ATTEMPT_STATES),
  output_asset_id: z.string().nullable(),
  approved_at: z.number().nullable(),
  created_at: z.number(),
  finished_at: z.number().nullable(),
});
export const AttemptSnapshotSchema = z.strictObject({
  id: z.string(),
  take_id: z.string(),
  number: z.number().int(),
  trigger: z.enum(["user", "auto_retry", "resume"]),
  state: z.enum(ATTEMPT_STATES),
  pause_reason: z.enum(PAUSE_REASONS).nullable(),
  auto_retry_count: z.number().int(),
  next_retry_at: z.number().nullable(),
  created_at: z.number(),
  submitted_at: z.number().nullable(),
  finished_at: z.number().nullable(),
});
