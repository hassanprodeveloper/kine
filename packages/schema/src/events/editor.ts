import * as z from "zod";
import { EditorOriginSchema } from "../editor";
import { defineEventSchemas } from "./map";

/** E0-T03, A-E0-8: a patch, never the document; the renderer refetches `editor.get`. */
export const EditorUpdatedSchema = z.strictObject({
  rev: z.number().int().min(1),
  origin: EditorOriginSchema,
});

declare module "./map" {
  interface EventMap {
    "editor.updated": z.infer<typeof EditorUpdatedSchema>;
  }
}
defineEventSchemas({ "editor.updated": EditorUpdatedSchema });
