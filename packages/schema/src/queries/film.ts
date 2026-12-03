// film.guide query (DL-97 (4)): the film guide as stored; all null when the project has none yet.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const FilmGuidePayloadSchema = z.strictObject({});
export const FilmGuideResultSchema = z.strictObject({
  markdown: z.string().nullable(),
  rev: z.number().int().nonnegative().nullable(),
  source: z.enum(["template", "llm", "user"]).nullable(),
  state: z.enum(["basic", "writing", "ready"]).nullable(),
});

declare module "./map" {
  interface QueryMap {
    "film.guide": { payload: z.input<typeof FilmGuidePayloadSchema>; result: z.output<typeof FilmGuideResultSchema> };
  }
}

defineQuerySchemas({
  "film.guide": { payload: FilmGuidePayloadSchema, result: FilmGuideResultSchema },
});
