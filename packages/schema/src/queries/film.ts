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

/** `film.context {}` (V17-T11): the newest `context/film.md` revision; null before script approval. */
export const FilmContextPayloadSchema = z.strictObject({});
export const FilmContextResultSchema = z
  .strictObject({ markdown: z.string(), rev: z.number().int().positive(), source: z.enum(["llm", "user"]) })
  .nullable();

declare module "./map" {
  interface QueryMap {
    "film.guide": { payload: z.input<typeof FilmGuidePayloadSchema>; result: z.output<typeof FilmGuideResultSchema> };
    "film.context": { payload: z.input<typeof FilmContextPayloadSchema>; result: z.output<typeof FilmContextResultSchema> };
  }
}

defineQuerySchemas({
  "film.guide": { payload: FilmGuidePayloadSchema, result: FilmGuideResultSchema },
  "film.context": { payload: FilmContextPayloadSchema, result: FilmContextResultSchema },
});
