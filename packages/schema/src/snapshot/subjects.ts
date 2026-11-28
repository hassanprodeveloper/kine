import * as z from "zod";
import { SubjectFieldsSchema } from "../entities";
import { SUBJECT_KINDS } from "../llm/script-extract";
import { defineSnapshotSections } from "./map";

/** A subject as `subject.upserted` patches build it (02 §3 subject; `fields_json` carried parsed). */
export const SubjectSnapshotSchema = z.strictObject({
  id: z.string(),
  kind: z.enum(SUBJECT_KINDS),
  name: z.string(),
  slug: z.string(),
  fields: SubjectFieldsSchema,
  node_id: z.string(),
});
export type SubjectSnapshot = z.output<typeof SubjectSnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Every subject that is not soft-deleted, in creation order. */
    subjects: SubjectSnapshot[];
  }
}
defineSnapshotSections({ subjects: z.array(SubjectSnapshotSchema) });
