import * as z from "zod";
import { VariantKindSchema } from "../entities";
import { PanelCropsSchema } from "../panel-crops";
import { defineEventSchemas } from "./map";

/** 02 §3 look row fields incl. `locked_sheet_asset_id` (changed only); `panel_crops_json` is carried parsed as `panel_crops`. */
export const LookUpsertedSchema = z.strictObject({
  subject_id: z.string().optional(),
  name: z.string().optional(),
  slug: z.string().optional(),
  description: z.string().optional(),
  locked_sheet_asset_id: z.string().nullable().optional(),
  locked_at: z.number().nullable().optional(),
  voice_ref_asset_id: z.string().nullable().optional(),
  derived_from_look_id: z.string().nullable().optional(),
  panel_crops: PanelCropsSchema.nullable().optional(),
  variant_kind: VariantKindSchema.nullable().optional(),
});

/** DL-80: the look was deleted (03 §2); `id` is the look, `subjectId` its subject. */
export const LookRemovedSchema = z.strictObject({ id: z.string(), subjectId: z.string() });

declare module "./map" {
  interface EventMap {
    "look.upserted": z.infer<typeof LookUpsertedSchema>;
    "look.removed": z.infer<typeof LookRemovedSchema>;
  }
}
defineEventSchemas({ "look.upserted": LookUpsertedSchema, "look.removed": LookRemovedSchema });
