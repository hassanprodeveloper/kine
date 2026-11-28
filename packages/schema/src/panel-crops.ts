// Panel crop boxes of a look's sheet (02 §3 look.panel_crops_json, Q-2-29): front / back / headshot, each a box
// {x, y, w, h} as fractions 0..1 of the sheet image. NULL in the column means "defaults" (`defaultPanelCrops`).
import * as z from "zod";

const EPS = 1e-9;
const fraction = z.number().min(0).max(1);

export const CropBoxSchema = z
  .strictObject({ x: fraction, y: fraction, w: fraction.positive(), h: fraction.positive() })
  .refine((b) => b.x + b.w <= 1 + EPS && b.y + b.h <= 1 + EPS, { message: "crop box leaves the sheet" });
export type CropBox = z.output<typeof CropBoxSchema>;

export const PanelCropsSchema = z.strictObject({ front: CropBoxSchema, back: CropBoxSchema, headshot: CropBoxSchema });
export type PanelCrops = z.output<typeof PanelCropsSchema>;

/** Smallest box edge the editor / clamp allows (fraction of the sheet). */
export const MIN_CROP_SIZE = 0.01;

/** Default thirds left to right (front, back, headshot), full height (Q-2-29). */
export function defaultPanelCrops(): PanelCrops {
  return {
    front: { x: 0, y: 0, w: 1 / 3, h: 1 },
    back: { x: 1 / 3, y: 0, w: 1 / 3, h: 1 },
    headshot: { x: 2 / 3, y: 0, w: 1 / 3, h: 1 },
  };
}

const bound = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function clampBox(b: CropBox, fallback: CropBox): CropBox {
  const src = [b.x, b.y, b.w, b.h].every(Number.isFinite) ? b : fallback;
  const w = bound(src.w, MIN_CROP_SIZE, 1);
  const h = bound(src.h, MIN_CROP_SIZE, 1);
  return { x: bound(src.x, 0, 1 - w), y: bound(src.y, 0, 1 - h), w, h };
}

/** Pulls every box inside the sheet (Q-2-69): the result always satisfies `PanelCropsSchema`. */
export function clampPanelCrops(c: PanelCrops): PanelCrops {
  const d = defaultPanelCrops();
  return { front: clampBox(c.front, d.front), back: clampBox(c.back, d.back), headshot: clampBox(c.headshot, d.headshot) };
}
