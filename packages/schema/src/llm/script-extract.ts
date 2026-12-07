// `script.extract` contract (08 §7 "script.extract fields", S2.4 VERIFIED schema style): every object closed
// (`additionalProperties: false`), unknown values `null` (`type: ["string", "null"]`), "never invent".
// `missing[]` is computed in code from the null fields (P10-f, DL-27); a model-supplied `missing` is tolerated
// (the S2.4 recordings carry one) but never read.
import * as z from "zod";

export const ScriptExtractInputSchema = z.strictObject({
  /** The approved script text. */
  text: z.string(),
  /** V5-T04: a short treatment summary (logline, structure, arc, beats) that guides sequence planning. */
  treatment: z.string().optional(),
});
export type ScriptExtractInput = z.infer<typeof ScriptExtractInputSchema>;

const nullableString = z.string().nullable();

export const ExtractedDialogueSchema = z.strictObject({
  speaker: z.string(),
  text: z.string(),
  parenthetical: nullableString,
});

export const ExtractedSceneSchema = z.strictObject({
  number: z.number().int(),
  slugline: nullableString,
  summary: nullableString,
  characters: z.array(z.string()),
  location: nullableString,
  estDurationSec: z.number().nullable(),
  dialogue: z.array(ExtractedDialogueSchema),
  /** Ignored: Kine recomputes it (`sceneMissing`). */
  missing: z.array(z.string()).optional(),
});
export type ExtractedScene = z.infer<typeof ExtractedSceneSchema>;

export const SUBJECT_KINDS = ["character", "prop", "location"] as const;

export const ExtractedSubjectSchema = z.strictObject({
  kind: z.enum(SUBJECT_KINDS),
  name: z.string(),
  role: nullableString,
  ageRange: nullableString,
  look: nullableString,
  personality: nullableString,
  voiceDescription: nullableString,
  firstSceneNumber: z.number().int(),
  /** DL-86: names of the fields the model inferred (not stated in the script). Optional for recorded outputs that predate it. */
  inferred: z.array(z.string()).optional(),
  /** Ignored: Kine recomputes it (`subjectMissing`). */
  missing: z.array(z.string()).optional(),
});
export type ExtractedSubject = z.infer<typeof ExtractedSubjectSchema>;

/** V5-T04 (DL-106 (5)): a proposed run of scenes. Optional on the output so recordings that predate it still validate. */
export const ExtractedSequenceSchema = z.strictObject({
  title: z.string(),
  actLabel: nullableString,
  summary: nullableString,
  sceneNumbers: z.array(z.number().int()),
});
export type ExtractedSequence = z.infer<typeof ExtractedSequenceSchema>;

export const ScriptExtractOutputSchema = z.strictObject({
  sequences: z.array(ExtractedSequenceSchema).optional(),
  scenes: z.array(ExtractedSceneSchema),
  subjects: z.array(ExtractedSubjectSchema),
});
export type ScriptExtractOutput = z.infer<typeof ScriptExtractOutputSchema>;

const SCENE_NULLABLE = ["slugline", "summary", "location", "estDurationSec"] as const;
const SUBJECT_NULLABLE = ["role", "ageRange", "look", "personality", "voiceDescription"] as const;

/** Names of the scene fields that are `null`, in schema order (computed, never taken from the model). */
export const sceneMissing = (s: ExtractedScene): string[] => SCENE_NULLABLE.filter((f) => s[f] === null);

/** Names of the subject fields that are `null`, in schema order (computed, never taken from the model). */
export const subjectMissing = (s: ExtractedSubject): string[] => SUBJECT_NULLABLE.filter((f) => s[f] === null);
