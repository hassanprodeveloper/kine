// project.next (V2-T05, ST-05): the operations that can start now, with their `meta`; blocked ones say why in plain words.
import * as z from "zod";
import { OperationMetaSchema } from "../operation-meta";
import { defineQuerySchemas } from "./map";

export const ProjectNextPayloadSchema = z.strictObject({});
export const ProjectNextItemSchema = z.strictObject({
  command: z.string(),
  scope: z.strictObject({ type: z.enum(["project", "scene"]), id: z.string() }),
  meta: OperationMetaSchema,
  blockedBy: z.strictObject({ stage: z.string(), reason: z.string() }).optional(),
});
export const ProjectNextResultSchema = z.strictObject({ next: z.array(ProjectNextItemSchema) });

declare module "./map" {
  interface QueryMap {
    "project.next": { payload: z.input<typeof ProjectNextPayloadSchema>; result: z.output<typeof ProjectNextResultSchema> };
  }
}

defineQuerySchemas({
  "project.next": { payload: ProjectNextPayloadSchema, result: ProjectNextResultSchema },
});
