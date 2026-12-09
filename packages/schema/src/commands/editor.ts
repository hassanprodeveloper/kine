import * as z from "zod";
import { EditorOriginSchema, EditorProjectSchema } from "../editor";
import { defineCommandSchemas } from "./map";

// editor.save (E0-T03, 03 §3 `editor`): replaces the editor project when baseRev is current. Emits editor.updated.
export const EditorSaveCommandPayloadSchema = z.strictObject({
  project: EditorProjectSchema,
  baseRev: z.number().int().nonnegative(),
  origin: EditorOriginSchema.default("user"),
});
export const EditorSaveCommandResultSchema = z.strictObject({ rev: z.number().int().min(1) });

declare module "./map" {
  interface CommandMap {
    "editor.save": { payload: z.input<typeof EditorSaveCommandPayloadSchema>; result: z.output<typeof EditorSaveCommandResultSchema> };
  }
}

defineCommandSchemas({
  "editor.save": { payload: EditorSaveCommandPayloadSchema, result: EditorSaveCommandResultSchema },
});
