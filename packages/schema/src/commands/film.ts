import * as z from "zod";
import { FilmBriefSchema } from "../film-brief";
import { defineCommandSchemas } from "./map";

/** `film.updateBrief {brief, applyStyle}` (DL-97 (2)): stores the brief; `applyStyle` re-seeds `style_json`. */
export const FilmUpdateBriefPayloadSchema = z.strictObject({ brief: FilmBriefSchema, applyStyle: z.boolean() });
export const FilmUpdateBriefResultSchema = z.strictObject({});

/** `film.updateGuide {markdown}` (DL-97 (4)): stores the user's edited guide; returns the new revision. */
export const FilmUpdateGuidePayloadSchema = z.strictObject({ markdown: z.string() });
export const FilmUpdateGuideResultSchema = z.strictObject({ rev: z.number().int().nonnegative() });

declare module "./map" {
  interface CommandMap {
    "film.updateBrief": { payload: z.input<typeof FilmUpdateBriefPayloadSchema>; result: z.output<typeof FilmUpdateBriefResultSchema> };
    "film.updateGuide": { payload: z.input<typeof FilmUpdateGuidePayloadSchema>; result: z.output<typeof FilmUpdateGuideResultSchema> };
  }
}

defineCommandSchemas({
  "film.updateBrief": { payload: FilmUpdateBriefPayloadSchema, result: FilmUpdateBriefResultSchema },
  "film.updateGuide": { payload: FilmUpdateGuidePayloadSchema, result: FilmUpdateGuideResultSchema },
});
