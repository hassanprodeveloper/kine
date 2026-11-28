import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineQuerySchemas } from "./map";

// `projects.list` (03 §4): the app.db registry rows behind the Home screen (02 §4 `projects`).
export const ProjectsListPayloadSchema = z.strictObject({});
export const ProjectRegistryEntrySchema = z.strictObject({
  id: UlidSchema,
  name: z.string(),
  absPath: z.string(),
  lastOpenedAt: z.number().nullable(),
  thumbnailRel: z.string().nullable(),
  /** Cached approved/total shots (02 §4 `progress_json`). */
  progress: z.strictObject({ approved: z.number().int(), total: z.number().int() }).nullable(),
  pausedReason: z.string().nullable(),
  /** True when the folder or its project.db is gone (10 §10). */
  missing: z.boolean(),
});
export const ProjectsListResultSchema = z.strictObject({ projects: z.array(ProjectRegistryEntrySchema) });
export type ProjectRegistryEntry = z.output<typeof ProjectRegistryEntrySchema>;

declare module "./map" {
  interface QueryMap {
    "projects.list": {
      payload: z.input<typeof ProjectsListPayloadSchema>;
      result: z.output<typeof ProjectsListResultSchema>;
    };
  }
}

defineQuerySchemas({
  "projects.list": { payload: ProjectsListPayloadSchema, result: ProjectsListResultSchema },
});
