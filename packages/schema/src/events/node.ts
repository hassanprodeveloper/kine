import * as z from "zod";
import { defineEventSchemas } from "./map";

export const NODE_TYPES = ["idea", "script", "sheet", "elements", "scenes", "shots", "film", "editor", "studio"] as const;
export const NODE_STATES = ["preparing", "working", "ready", "failed", "interrupted", "paused"] as const;
export const NODE_APPROVALS = ["none", "approved", "locked"] as const;

/** 02 §3 node row fields (changed only). `state_reason_json` is carried parsed as `state_reason`. */
export const NodeUpsertedSchema = z.strictObject({
  type: z.enum(NODE_TYPES).optional(),
  canvas: z.string().optional(),
  ref_id: z.string().nullable().optional(),
  idem_key: z.string().optional(),
  state: z.enum(NODE_STATES).optional(),
  state_reason: z
    .strictObject({ code: z.string(), message: z.string(), retryable: z.boolean() })
    .nullable()
    .optional(),
  approval: z.enum(NODE_APPROVALS).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  created_at: z.number().optional(),
  updated_at: z.number().optional(),
});

export const NodeRemovedSchema = z.strictObject({});

declare module "./map" {
  interface EventMap {
    "node.upserted": z.infer<typeof NodeUpsertedSchema>;
    "node.removed": z.infer<typeof NodeRemovedSchema>;
  }
}
defineEventSchemas({ "node.upserted": NodeUpsertedSchema, "node.removed": NodeRemovedSchema });
