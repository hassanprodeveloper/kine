import { z } from "zod";

/** Spec 18 §2 "Effort list": a lowercase slug; the backend's manifest says which values it offers. */
export const BrainEffortSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);

/** The film brain (DL-134): backend, model and effort stored in `project.brain_json`. */
export const BrainSettingsSchema = z.strictObject({
  backend: z.string().min(1),
  model: z.string().min(1),
  effort: BrainEffortSchema,
});
export type BrainSettings = z.infer<typeof BrainSettingsSchema>;
