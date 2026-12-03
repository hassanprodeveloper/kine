import * as z from "zod";
import { FilmBriefSchema } from "../film-brief";
import { BenchmarkSchema, ProjectPreferencesSchema, StyleLockSchema, StylePolicySchema, VideoTypeSchema } from "../preferences";
import { defineEventSchemas } from "./map";

/** 03 §2: name, settings, style, paused_reason. */
export const ProjectUpdatedSchema = z.strictObject({
  name: z.string().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  style: z.record(z.string(), z.unknown()).optional(),
  brief: FilmBriefSchema.optional(),
  videoType: VideoTypeSchema.optional(),
  preferences: ProjectPreferencesSchema.optional(),
  benchmark: BenchmarkSchema.nullable().optional(),
  styleLock: StyleLockSchema.optional(),
  stylePolicy: StylePolicySchema.optional(),
  paused_reason: z.string().nullable().optional(),
});

declare module "./map" {
  interface EventMap {
    "project.updated": z.infer<typeof ProjectUpdatedSchema>;
  }
}
defineEventSchemas({ "project.updated": ProjectUpdatedSchema });
