import * as z from "zod";
import { ATTEMPT_STATES } from "./attempt";
import { defineEventSchemas } from "./map";

/** 03 §2: status, kind, output_asset_id, approved_at, review, usage (provider-reported only, DL-17). */
export const TakeUpsertedSchema = z.strictObject({
  card_id: z.string().optional(),
  number: z.number().int().optional(),
  variant_index: z.number().int().optional(),
  kind: z.enum(["draft", "final", "standard"]).optional(),
  parent_take_id: z.string().nullable().optional(),
  model_id: z.string().nullable().optional(),
  provider: z.string().nullable().optional(),
  status: z.enum(ATTEMPT_STATES).optional(),
  output_asset_id: z.string().nullable().optional(),
  review: z.record(z.string(), z.unknown()).nullable().optional(),
  /** V8-T03: the end state JSON (DL-V8-T08). */
  end_state_json: z.string().nullable().optional(),
  approved_at: z.number().nullable().optional(),
  usage: z.record(z.string(), z.unknown()).nullable().optional(),
  created_at: z.number().optional(),
  finished_at: z.number().nullable().optional(),
});

declare module "./map" {
  interface EventMap {
    "take.upserted": z.infer<typeof TakeUpsertedSchema>;
  }
}
defineEventSchemas({ "take.upserted": TakeUpsertedSchema });
