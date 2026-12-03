import * as z from "zod";
import { SubjectFieldsSchema } from "../entities";
import { SUBJECT_KINDS } from "../llm/script-extract";
import { defineEventSchemas } from "./map";

/** 02 §3 subject row fields (changed only); `fields_json` is carried parsed as `fields`. */
export const SubjectUpsertedSchema = z.strictObject({
  kind: z.enum(SUBJECT_KINDS).optional(),
  name: z.string().optional(),
  slug: z.string().optional(),
  fields: SubjectFieldsSchema.optional(),
  node_id: z.string().optional(),
});

/** Soft delete (Q-2-13): the entity leaves the stores; its folder stays. */
export const SubjectRemovedSchema = z.strictObject({});

declare module "./map" {
  interface EventMap {
    "subject.upserted": z.infer<typeof SubjectUpsertedSchema>;
    "subject.removed": z.infer<typeof SubjectRemovedSchema>;
  }
}
defineEventSchemas({ "subject.upserted": SubjectUpsertedSchema, "subject.removed": SubjectRemovedSchema });
