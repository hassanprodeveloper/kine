// `scene.edit` contract (08 §7, S4-T05, W18/R2): Claude edits ONE scene before approval: text, characters, looks, location.
// The input carries the scene as it is plus the subjects it may use; the output names only what changes (absent = keep).
// Every object closed, like the other steps.
import * as z from "zod";

const LookRefSchema = z.strictObject({ lookId: z.string(), name: z.string() });

export const SceneEditInputSchema = z.strictObject({
  /** The scenes node: the run is recorded on it. */
  nodeId: z.string(),
  sceneId: z.string(),
  request: z.string().trim().min(1),
  scene: z.strictObject({
    slugline: z.string().nullable(),
    summary: z.string().nullable(),
    location: z.strictObject({ subjectId: z.string(), name: z.string() }).nullable(),
    characters: z.array(z.strictObject({ subjectId: z.string(), name: z.string(), lookId: z.string().nullable() })),
  }),
  /** Every live subject Claude may pick from, with its looks. */
  subjects: z.array(z.strictObject({ subjectId: z.string(), name: z.string(), kind: z.enum(["character", "prop", "location"]), looks: z.array(LookRefSchema) })),
});
export type SceneEditInput = z.infer<typeof SceneEditInputSchema>;

export const SceneEditOutputSchema = z.strictObject({
  /** One or two sentences for the user about what changed. */
  reply: z.string().trim().min(1),
  slugline: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  /** A location subject id, or null to clear it. */
  locationSubjectId: z.string().nullable().optional(),
  /** The full list of the scene's characters (each with the look to use, null = the subject's default). */
  characters: z.array(z.strictObject({ subjectId: z.string(), lookId: z.string().nullable() })).optional(),
});
export type SceneEditOutput = z.infer<typeof SceneEditOutputSchema>;
