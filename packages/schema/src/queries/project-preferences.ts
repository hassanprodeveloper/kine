// project.preferences query (DL-111): the director's inputs as resolved for this film, with their sources.
import * as z from "zod";
import { DirectorProfileSchema } from "../director-profile";
import { BenchmarkSchema, PreferenceSourceSchema, StyleLockSchema, StylePolicySchema, VideoTypeSchema } from "../preferences";
import { defineQuerySchemas } from "./map";

export const ProjectPreferencesPayloadSchema = z.strictObject({});
export const PreferenceFieldSchema = z.strictObject({
  key: z.string(),
  label: z.string(),
  type: z.enum(["number", "text", "choice", "boolean", "list"]),
  why: z.string(),
  value: z.unknown(),
  source: PreferenceSourceSchema,
});
export const ProjectPreferencesResultSchema = z.strictObject({
  videoType: VideoTypeSchema,
  /** The effective video-type profile (overrides applied). */
  profile: DirectorProfileSchema,
  fields: z.array(PreferenceFieldSchema),
  custom: z.array(z.strictObject({ key: z.string(), label: z.string(), value: z.unknown(), source: PreferenceSourceSchema })),
  benchmark: BenchmarkSchema.nullable(),
  stylePolicy: StylePolicySchema,
  styleLock: StyleLockSchema.nullable(),
});

declare module "./map" {
  interface QueryMap {
    "project.preferences": { payload: z.input<typeof ProjectPreferencesPayloadSchema>; result: z.output<typeof ProjectPreferencesResultSchema> };
  }
}

defineQuerySchemas({
  "project.preferences": { payload: ProjectPreferencesPayloadSchema, result: ProjectPreferencesResultSchema },
});
