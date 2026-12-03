import * as z from "zod";
import { defineEventSchemas } from "./map";

export const ASSET_STATES = ["pending", "downloading", "ready", "failed", "lost", "deleted"] as const;

/** 03 §2: state, mime, dims, duration. No paths beyond `rel_path`, no provider URLs. */
export const AssetUpdatedSchema = z.strictObject({
  kind: z.enum(["image", "video", "audio", "text"]).optional(),
  role: z
    .enum(["sheet", "keyframe", "take", "voice_ref", "import", "proxy", "poster", "frame_sample", "export"])
    .optional(),
  rel_path: z.string().optional(),
  state: z.enum(ASSET_STATES).optional(),
  origin: z.enum(["generated", "imported", "derived"]).optional(),
  parent_asset_id: z.string().nullable().optional(),
  mime: z.string().nullable().optional(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  duration_ms: z.number().nullable().optional(),
  size_bytes: z.number().nullable().optional(),
});

declare module "./map" {
  interface EventMap {
    "asset.updated": z.infer<typeof AssetUpdatedSchema>;
  }
}
defineEventSchemas({ "asset.updated": AssetUpdatedSchema });
