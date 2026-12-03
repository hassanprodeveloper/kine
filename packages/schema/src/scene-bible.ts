import * as z from "zod";

// Scene bible (V6-T01, spec 02 §scene): the facts every shot of a scene repeats. Written by hand (`scene.setBible`) or by the Claude step (V6-T11).
const Field = z.string().trim().min(1).max(200);

export const ScenePresentSchema = z.strictObject({
  /** The subject linked to the scene, or null for someone not in the subject list. */
  subjectId: z.string().nullable(),
  name: z.string().trim().min(1).max(80),
});

export const SceneBibleSchema = z.strictObject({
  place: Field,
  time: Field,
  weather: Field,
  light: Field,
  present: z.array(ScenePresentSchema).max(20),
  carriesOver: z.array(Field).max(10),
});
export type SceneBible = z.output<typeof SceneBibleSchema>;
