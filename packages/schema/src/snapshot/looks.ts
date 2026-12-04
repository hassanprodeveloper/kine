import * as z from "zod";
import { VariantKindSchema } from "../entities";
import { PanelCropsSchema } from "../panel-crops";
import { defineSnapshotSections } from "./map";

/** A look as `look.upserted` patches build it (02 §3 look; `panel_crops_json` carried parsed). */
export const LookSnapshotSchema = z.strictObject({
  id: z.string(),
  subject_id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  locked_sheet_asset_id: z.string().nullable(),
  locked_at: z.number().nullable(),
  voice_ref_asset_id: z.string().nullable(),
  derived_from_look_id: z.string().nullable(),
  panel_crops: PanelCropsSchema.nullable(),
  variant_kind: VariantKindSchema.nullable(),
});
export type LookSnapshot = z.output<typeof LookSnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Looks of the subjects that are not soft-deleted. */
    looks: LookSnapshot[];
  }
}
defineSnapshotSections({ looks: z.array(LookSnapshotSchema) });
