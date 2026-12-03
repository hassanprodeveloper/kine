import * as z from "zod";
import { UlidSchema } from "../ids";
import { FilmBriefSchema } from "../film-brief";
import { defineCommandSchemas } from "./map";

// Project lifecycle commands (03 §3 `project`). create/open/close are implemented by task 1.17;
// rename/trash have their schemas here and their handlers in 1.18 (Q-1-50). All run on the app stream:
// they act on the registry, before a project stream exists.
export const ProjectCreatePayloadSchema = z.strictObject({
  name: z.string().trim().min(1),
  /** DL-97 (2): without a brief the film is created as before (no brief, no guide). */
  brief: FilmBriefSchema.optional(),
  /** DL-93 level 2: saved to `settings_json.defaultVideoModel`. */
  defaultVideoModel: z.string().min(1).optional(),
});
export const ProjectCreateResultSchema = z.strictObject({
  id: UlidSchema,
  name: z.string(),
  slug: z.string(),
  absPath: z.string(),
  /** e.g. the slug was shortened because the projects root is deep (10 §2). */
  warnings: z.array(z.string()),
});

export const ProjectOpenPayloadSchema = z.strictObject({
  id: UlidSchema,
  /** Confirms "Open anyway?" for a lock left by another host (10 §9). */
  takeOver: z.boolean().optional(),
});
export const ProjectOpenResultSchema = z.strictObject({
  id: UlidSchema,
  /** True when the project was written by a newer Kine (02 §7): show the "Update Kine" banner. */
  readOnly: z.boolean(),
});

export const ProjectClosePayloadSchema = z.strictObject({ id: UlidSchema });
export const ProjectCloseResultSchema = z.strictObject({ id: UlidSchema });

/** `project.rename` changes `name` only; the folder and slug never change (10 §1, Task 1.18). */
export const ProjectRenamePayloadSchema = z.strictObject({ id: UlidSchema, name: z.string().trim().min(1) });
export const ProjectRenameResultSchema = z.strictObject({ id: UlidSchema, name: z.string() });

export const ProjectTrashPayloadSchema = z.strictObject({ id: UlidSchema });
export const ProjectTrashResultSchema = z.strictObject({ id: UlidSchema });

declare module "./map" {
  interface CommandMap {
    "project.create": {
      payload: z.input<typeof ProjectCreatePayloadSchema>;
      result: z.output<typeof ProjectCreateResultSchema>;
    };
    "project.open": {
      payload: z.input<typeof ProjectOpenPayloadSchema>;
      result: z.output<typeof ProjectOpenResultSchema>;
    };
    "project.close": {
      payload: z.input<typeof ProjectClosePayloadSchema>;
      result: z.output<typeof ProjectCloseResultSchema>;
    };
    "project.rename": {
      payload: z.input<typeof ProjectRenamePayloadSchema>;
      result: z.output<typeof ProjectRenameResultSchema>;
    };
    "project.trash": {
      payload: z.input<typeof ProjectTrashPayloadSchema>;
      result: z.output<typeof ProjectTrashResultSchema>;
    };
  }
}

defineCommandSchemas({
  "project.create": { payload: ProjectCreatePayloadSchema, result: ProjectCreateResultSchema },
  "project.open": { payload: ProjectOpenPayloadSchema, result: ProjectOpenResultSchema },
  "project.close": { payload: ProjectClosePayloadSchema, result: ProjectCloseResultSchema },
  "project.rename": { payload: ProjectRenamePayloadSchema, result: ProjectRenameResultSchema },
  "project.trash": { payload: ProjectTrashPayloadSchema, result: ProjectTrashResultSchema },
});
