import * as z from "zod";

// ShotSpec (05 §5): the structured fields of one shot, stored in `shot.spec_json`. Claude writes them (`shot.writePrompts`),
// the user can edit them. Q-V13-1: V7-T02 extends this file with cuts (DL-105) instead of creating a second schema.
export const SHOT_SIZES = ["ECU", "CU", "MCU", "MS", "MLS", "LS", "ELS", "OTS", "POV", "INSERT"] as const;
export const SHOT_REF_ROLES = ["character", "prop", "location", "keyframe_start", "keyframe_end", "chain_frame", "voice", "style"] as const;

const Text = z.string().nullable();

export const ShotSpecRefSchema = z.strictObject({
  role: z.enum(SHOT_REF_ROLES),
  subjectId: z.string().nullable(),
  lookId: z.string().nullable(),
  assetId: z.string().nullable(),
  purpose: Text,
});

export const ShotSpecSchema = z.strictObject({
  subjectAction: z.string(),
  shotSize: z.enum(SHOT_SIZES).nullable(),
  cameraAngle: Text,
  cameraMovement: Text,
  lens: Text,
  lighting: Text,
  mood: Text,
  environment: Text,
  dialogue: z.array(z.strictObject({ speakerSubjectId: z.string(), line: z.string(), delivery: Text })),
  sound: Text,
  durationSec: z.number(),
  references: z.array(ShotSpecRefSchema),
  continuityNotes: Text,
  negative: Text,
});
export type ShotSpec = z.infer<typeof ShotSpecSchema>;

// ShotSpec v2 (05 §5, DL-105): one shot holds one or more cuts that tile 0 … durationSec. `ShotCut` has no id (the row id is internal).
export const ShotCutSchema = z.strictObject({
  ord: z.number().int().min(1),
  startSec: z.number().min(0),
  endSec: z.number(),
  framing: z.enum(SHOT_SIZES).nullable(),
  angle: Text,
  move: Text,
  action: z.string().min(1).max(2000),
  dialogue: z.string().max(2000).nullable(),
  refs: z.array(ShotSpecRefSchema),
}).refine((c) => c.endSec > c.startSec, { message: "endSec must be after startSec", path: ["endSec"] });
export type ShotCut = z.infer<typeof ShotCutSchema>;
/** The `shot.setCuts` input item: the same fields as `ShotCut`. */
export const ShotCutInputSchema = ShotCutSchema;
export type ShotCutInput = z.input<typeof ShotCutInputSchema>;

const TILING_EPS = 1e-6;
/** Why `cuts` do not tile the shot from 0 without gap or overlap, or null (DL-105 (2)). */
export function cutsTilingProblem(cuts: readonly Pick<ShotCut, "ord" | "startSec" | "endSec">[]): string | null {
  if (cuts.length === 0) return "a shot needs at least one cut";
  let prevEnd = 0;
  for (const [i, c] of cuts.entries()) {
    if (c.ord !== i + 1) return `cut numbers must run 1 to ${cuts.length} in order`;
    if (c.endSec <= c.startSec) return `cut ${c.ord} must end after it starts`;
    if (Math.abs(c.startSec - prevEnd) > TILING_EPS) {
      return i === 0 ? "the first cut must start at 0" : `cut ${c.ord} must start where cut ${c.ord - 1} ends (${prevEnd}s)`;
    }
    prevEnd = c.endSec;
  }
  return null;
}

/** One advisory finding of the prompt lint (spec 05 §6a); never blocks Generate. */
export const PromptLintIssueSchema = z
  .object({
    code: z.enum(["too_long", "contradiction", "unowned_ref", "vague_word"]),
    severity: z.enum(["warn", "error"]),
    message: z.string(),
    match: z.string().nullable(),
  })
  .strict();
export type PromptLintIssue = z.infer<typeof PromptLintIssueSchema>;
