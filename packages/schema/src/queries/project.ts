import * as z from "zod";
import { projectSnapshotSchema, type ProjectSnapshot } from "../snapshot";
import { defineQuerySchemas } from "./map";

// `project.snapshot` (03 §4, Q-1-50): base `project` + `lastSeq`, plus one key per registered section.
export const ProjectSnapshotPayloadSchema = z.strictObject({});
/** Lazy: sections register as their `snapshot/<entity>.ts` files load, in any order. */
export const ProjectSnapshotResultSchema = z.lazy(() => projectSnapshotSchema());

declare module "./map" {
  interface QueryMap {
    "project.snapshot": {
      payload: z.input<typeof ProjectSnapshotPayloadSchema>;
      result: ProjectSnapshot;
    };
  }
}

defineQuerySchemas({
  "project.snapshot": { payload: ProjectSnapshotPayloadSchema, result: ProjectSnapshotResultSchema },
});
