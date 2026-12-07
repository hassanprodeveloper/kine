// `look.derive` step contract (V3-T05, DL-111): six style-axis texts proposed from a description and/or one reference image.
// The user edits and locks them (`style.lock`); nothing here is stored.
import * as z from "zod";
import { STYLE_AXES } from "./preferences";

const AxisText = z.string().trim().min(1).max(120);
export const LookDeriveOutputSchema = z.strictObject({
  axes: z.strictObject(Object.fromEntries(STYLE_AXES.map((k) => [k, AxisText])) as Record<(typeof STYLE_AXES)[number], typeof AxisText>),
});
export type LookDeriveOutput = z.infer<typeof LookDeriveOutputSchema>;

export const LOOK_DERIVE_DESCRIPTION_MAX = 2000;
export const LookDeriveInputSchema = z.strictObject({
  nodeId: z.string(),
  description: z.string().max(LOOK_DERIVE_DESCRIPTION_MAX).optional(),
  image: z.strictObject({ relPath: z.string().min(1), mime: z.string().min(1) }).optional(),
});
export type LookDeriveInput = z.infer<typeof LookDeriveInputSchema>;
