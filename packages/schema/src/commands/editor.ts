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

// editor.assemble (E1-T02a, A-E1-3): builds the stored editor project from the assembly plan when none exists yet (rev 0).
export const EditorAssembleCommandPayloadSchema = z.strictObject({});
export const EditorAssembleCommandResultSchema = z.strictObject({ rev: z.number().int().nonnegative(), assembled: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "editor.save": { payload: z.input<typeof EditorSaveCommandPayloadSchema>; result: z.output<typeof EditorSaveCommandResultSchema> };
    "editor.assemble": { payload: z.input<typeof EditorAssembleCommandPayloadSchema>; result: z.output<typeof EditorAssembleCommandResultSchema> };
  }
}

defineCommandSchemas({
  "editor.save": { payload: EditorSaveCommandPayloadSchema, result: EditorSaveCommandResultSchema },
  "editor.assemble": { payload: EditorAssembleCommandPayloadSchema, result: EditorAssembleCommandResultSchema },
});
