// editor.get (E0-T03, DL-134): the per-film editor project, its revision and the project fps. Read-only.
import * as z from "zod";
import { EditorProjectSchema } from "../editor";
import { defineQuerySchemas } from "./map";

export const EditorGetPayloadSchema = z.strictObject({});
export const EditorGetResultSchema = z.strictObject({
  project: EditorProjectSchema,
  rev: z.number().int().nonnegative(),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30)]),
});

declare module "./map" {
  interface QueryMap {
    "editor.get": { payload: z.input<typeof EditorGetPayloadSchema>; result: z.output<typeof EditorGetResultSchema> };
  }
}

defineQuerySchemas({
  "editor.get": { payload: EditorGetPayloadSchema, result: EditorGetResultSchema },
});
