import * as z from "zod";
import { ASPECT_RATIOS } from "./film-brief";

// Video-type profile (DL-111, V3-T08): a data file per video type. `inputs` extend the common preference fields.
export const PROFILE_INPUT_TYPES = ["number", "text", "choice", "boolean", "list"] as const;
export const ProfileInputSchema = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(PROFILE_INPUT_TYPES),
  default: z.unknown(),
  why: z.string(),
  options: z.array(z.string()).optional(),
});
export type ProfileInput = z.output<typeof ProfileInputSchema>;

export const DirectorProfileSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  inputs: z.array(ProfileInputSchema),
  defaultLengthSec: z.number().positive().nullable(),
  defaultAspectRatio: z.enum(ASPECT_RATIOS),
  structureOptions: z.array(z.string()),
  shotRules: z.array(z.string()),
  soundRules: z.array(z.string()),
  pacing: z.record(z.string(), z.number().nullable()),
  checks: z.array(z.string()),
});
export type DirectorProfile = z.output<typeof DirectorProfileSchema>;

/** The profile settings a project may override (`profileOverrides` keys). */
export const PROFILE_SETTING_KEYS = ["defaultLengthSec", "defaultAspectRatio", "structureOptions", "shotRules", "soundRules", "pacing", "checks"] as const;
