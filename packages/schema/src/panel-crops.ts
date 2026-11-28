// Panel crop boxes of a look's sheet (02 §3 look.panel_crops_json, Q-2-29): front / back / headshot, each a box
// {x, y, w, h} as fractions 0..1 of the sheet image. NULL in the column means "defaults" (2.09 adds the defaults).
import * as z from "zod";

const EPS = 1e-9;
const fraction = z.number().min(0).max(1);

export const CropBoxSchema = z
  .strictObject({ x: fraction, y: fraction, w: fraction.positive(), h: fraction.positive() })
  .refine((b) => b.x + b.w <= 1 + EPS && b.y + b.h <= 1 + EPS, { message: "crop box leaves the sheet" });
export type CropBox = z.output<typeof CropBoxSchema>;

export const PanelCropsSchema = z.strictObject({ front: CropBoxSchema, back: CropBoxSchema, headshot: CropBoxSchema });
export type PanelCrops = z.output<typeof PanelCropsSchema>;
