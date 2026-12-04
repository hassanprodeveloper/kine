// Treatment artifact (V5, DL-121, 02 "Treatment"): three candidate structures with the reason for the chosen one, logline, arc,
// benchmark, shot list (a reason per shot) and beat sheet. Stored as `context/treatment.json`.
import * as z from "zod";

export const TREATMENT_BEAT_KINDS = ["hook", "setup", "turn", "climax", "ending", "other"] as const;

const StructureSchema = z.strictObject({ name: z.string().min(1).max(80), outline: z.string().min(1).max(400), reason: z.string().min(1).max(300) });

export const TreatmentSchema = z.strictObject({
  structures: z.array(StructureSchema).length(3),
  chosenIndex: z.number().int().min(0).max(2),
  chosenReason: z.string().min(1).max(300),
  logline: z.string().min(1).max(300),
  subject: z.string().min(1).max(120),
  goal: z.string().min(1).max(200),
  openingQuestion: z.string().min(1).max(200),
  arc: z.strictObject({ setup: z.string().min(1).max(400), turn: z.string().min(1).max(400), ending: z.string().min(1).max(400) }),
  endingAnswer: z.string().min(1).max(200),
  benchmark: z.strictObject({ learn: z.string().max(400), avoid: z.string().max(400) }).nullable(),
  shotList: z.array(z.strictObject({ shot: z.string().min(1).max(200), reason: z.string().min(1).max(200), beatIndex: z.number().int().nullable() })).max(60),
  beats: z.array(z.strictObject({ kind: z.enum(TREATMENT_BEAT_KINDS), atSec: z.number().min(0), text: z.string().min(1).max(300) })).min(1).max(40),
});
export type Treatment = z.output<typeof TreatmentSchema>;

export const TreatmentFileSchema = z.strictObject({
  version: z.literal(1),
  source: z.enum(["llm", "user"]),
  updatedAt: z.number().int(),
  treatment: TreatmentSchema,
});
export type TreatmentFile = z.output<typeof TreatmentFileSchema>;

/** `treatment.write` step input (V5-T11, Q-V5-5): the context the command assembled; the step adds nothing else. */
export const TreatmentWriteInputSchema = z.strictObject({
  nodeId: z.string(),
  idea: z.strictObject({ premise: z.string(), logline: z.string().nullable(), synopsis: z.string().nullable(), acts: z.array(z.strictObject({ name: z.string(), summary: z.string() })) }).nullable(),
  script: z.strictObject({ text: z.string(), cut: z.boolean() }).nullable(),
  brief: z.unknown().nullable(),
  videoType: z.string(),
  structureOptions: z.array(z.string()),
  defaultLengthSec: z.number().nullable(),
  preferences: z.strictObject({ lengthSec: z.number().nullable(), aspectRatio: z.string().nullable(), mustHaveShots: z.array(z.string()) }),
  benchmark: z.strictObject({ learn: z.string(), avoid: z.string() }).nullable(),
  styleLock: z.string().nullable(),
  /** The film length the beats are checked against: preference, else profile default, else null (no check). */
  filmLengthSec: z.number().nullable(),
});
export type TreatmentWriteInput = z.output<typeof TreatmentWriteInputSchema>;

export const TreatmentWriteOutputSchema = z.strictObject({ treatment: TreatmentSchema });
export type TreatmentWriteOutput = z.output<typeof TreatmentWriteOutputSchema>;
