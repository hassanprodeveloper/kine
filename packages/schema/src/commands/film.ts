import * as z from "zod";
import { FilmBriefSchema } from "../film-brief";
import { defineCommandSchemas } from "./map";

/** `film.updateBrief {brief, applyStyle}` (DL-97 (2)): stores the brief; `applyStyle` re-seeds `style_json`. */
export const FilmUpdateBriefPayloadSchema = z.strictObject({ brief: FilmBriefSchema, applyStyle: z.boolean() });
export const FilmUpdateBriefResultSchema = z.strictObject({});

declare module "./map" {
  interface CommandMap {
    "film.updateBrief": { payload: z.input<typeof FilmUpdateBriefPayloadSchema>; result: z.output<typeof FilmUpdateBriefResultSchema> };
  }
}

defineCommandSchemas({
  "film.updateBrief": { payload: FilmUpdateBriefPayloadSchema, result: FilmUpdateBriefResultSchema },
});
