// Panel crops of a look's sheet (02 §3 look.panel_crops_json, Q-2-29): the crop boxes in effect and their validation.
// Boxes are fractions 0..1 of the sheet; no crop image files are produced in slice 2.
import { defaultPanelCrops, PanelCropsSchema, type PanelCrops } from '@kine/schema';

export type CropsValidation = { ok: true; crops: PanelCrops } | { ok: false; error: string };

/** Inside 0..1 (`x+w<=1`, `y+h<=1`) with `w,h > 0` for front, back and headshot. */
export function validatePanelCrops(value: unknown): CropsValidation {
  const r = PanelCropsSchema.safeParse(value);
  return r.success ? { ok: true, crops: r.data } : { ok: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
}

/** The saved crops, or the default thirds when the look has none (NULL) or the stored value is invalid. */
export function effectivePanelCrops(look: { panel_crops?: unknown }): PanelCrops {
  const v = validatePanelCrops(look.panel_crops);
  return v.ok ? v.crops : defaultPanelCrops();
}
