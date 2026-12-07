import * as z from "zod";
import { FilmBriefSchema } from "../film-brief";
import { defineCommandSchemas } from "./map";

/** `film.updateBrief {brief, applyStyle}` (DL-97 (2)): stores the brief; `applyStyle` re-seeds `style_json`. */
export const FilmUpdateBriefPayloadSchema = z.strictObject({ brief: FilmBriefSchema, applyStyle: z.boolean() });
export const FilmUpdateBriefResultSchema = z.strictObject({});

/** `film.updateGuide {markdown}` (DL-97 (4)): stores the user's edited guide; returns the new revision. */
export const FilmUpdateGuidePayloadSchema = z.strictObject({ markdown: z.string() });
export const FilmUpdateGuideResultSchema = z.strictObject({ rev: z.number().int().nonnegative() });

/**
 * `filmContext.update` (V17-T11): `propose` runs the `filmContext.update` step and stores nothing (the result is read with
 * `llm.runResult {runId}`); `write` stores the text as the next `context/film.md` revision with its source.
 */
export const FilmContextUpdatePayloadSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("propose") }),
  z.strictObject({ mode: z.literal("write"), markdown: z.string().trim().min(1), source: z.enum(["user", "llm"]) }),
]);
export const FilmContextUpdateResultSchema = z.union([
  z.strictObject({ runId: z.string() }),
  z.strictObject({ rev: z.number().int().positive(), words: z.number().int().nonnegative() }),
]);

declare module "./map" {
  interface CommandMap {
    "film.updateBrief": { payload: z.input<typeof FilmUpdateBriefPayloadSchema>; result: z.output<typeof FilmUpdateBriefResultSchema> };
    "film.updateGuide": { payload: z.input<typeof FilmUpdateGuidePayloadSchema>; result: z.output<typeof FilmUpdateGuideResultSchema> };
    "filmContext.update": { payload: z.input<typeof FilmContextUpdatePayloadSchema>; result: z.output<typeof FilmContextUpdateResultSchema> };
  }
}

defineCommandSchemas({
  "film.updateBrief": { payload: FilmUpdateBriefPayloadSchema, result: FilmUpdateBriefResultSchema },
  "film.updateGuide": { payload: FilmUpdateGuidePayloadSchema, result: FilmUpdateGuideResultSchema },
  "filmContext.update": { payload: FilmContextUpdatePayloadSchema, result: FilmContextUpdateResultSchema },
});
