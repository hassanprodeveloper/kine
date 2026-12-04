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
