// `project.snapshot` is composed from per-entity sections (Q-1-50). The base carries `project` and
// `lastSeq`; each `snapshot/<entity>.ts` file augments `ProjectSnapshotSections` and registers its
// section schema with `defineSnapshotSections({...})` at module load.
import * as z from "zod";
import { FilmBriefSchema } from "../film-brief";
import { BenchmarkSchema, ProjectPreferencesSchema, StyleLockSchema, StylePolicySchema, VideoTypeSchema } from "../preferences";
import { ProjectSettingsSchema, ProjectStyleSchema } from "../entities";

export const ProjectSnapshotProjectSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  schema_version: z.number().int(),
  settings: ProjectSettingsSchema,
  style: ProjectStyleSchema,
  /** DL-97: the film brief; null when the film was created without one. */
  brief: FilmBriefSchema.nullable(),
  video_type: VideoTypeSchema,
  preferences: ProjectPreferencesSchema,
  benchmark: BenchmarkSchema.nullable(),
  style_policy: StylePolicySchema,
  style_lock: StyleLockSchema.nullable(),
  script_locked_version_id: z.string().nullable(),
  paused_reason: z.string().nullable(),
  created_at: z.number(),
  updated_at: z.number(),
});

export const ProjectSnapshotBaseSchema = z.strictObject({
  project: ProjectSnapshotProjectSchema,
  lastSeq: z.number().int().nonnegative(),
});
export type ProjectSnapshotBase = z.output<typeof ProjectSnapshotBaseSchema>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- augmented per snapshot file (Q-1-50)
export interface ProjectSnapshotSections {}
export type ProjectSnapshot = ProjectSnapshotBase & ProjectSnapshotSections;

export const snapshotSectionSchemas: Record<string, z.ZodType> = {};

export function defineSnapshotSections(defs: Record<string, z.ZodType>): void {
  for (const [key, schema] of Object.entries(defs)) {
    if (key in snapshotSectionSchemas) throw new Error(`duplicate snapshot section: ${key}`);
    snapshotSectionSchemas[key] = schema;
  }
}

/** Base plus every registered section as a top-level key (03 §4). Built on use: files load in any order. */
export function projectSnapshotSchema(): z.ZodType<ProjectSnapshot> {
  return ProjectSnapshotBaseSchema.extend(snapshotSectionSchemas) as unknown as z.ZodType<ProjectSnapshot>;
}
