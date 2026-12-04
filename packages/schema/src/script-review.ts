// Script review (V5-T05, Q-V5-7, DL-121): one Claude pass over the script (and the treatment when present) returning problems with suggestions.
// It rewrites nothing; the human decides (DL-50).
import * as z from "zod";
import { FilmBriefSchema } from "./film-brief";
import { TreatmentSchema } from "./treatment";

export const SCRIPT_REVIEW_AREAS = ["structure", "character", "dialogue", "pacing", "clarity", "continuity"] as const;
export const SCRIPT_REVIEW_MAX_PROBLEMS = 30;
/** The script text sent to the step is cut at this many characters (08 §9). */
export const SCRIPT_REVIEW_MAX_CHARS = 120_000;

/** `script.review` step input. `scriptCut` is true when `script` was cut at the cap. */
export const ScriptReviewInputSchema = z.strictObject({
  nodeId: z.string(),
  script: z.string(),
  scriptCut: z.boolean(),
  /** Number of scenes the film has (0 before approval); a problem's `sceneNumber` may not exceed it when it is above 0. */
  sceneCount: z.number().int().min(0),
  treatment: TreatmentSchema.pick({ logline: true, arc: true, beats: true }).extend({ structure: z.string() }).nullable(),
  brief: FilmBriefSchema.nullable(),
  videoType: z.string(),
  structureOptions: z.array(z.string()),
});
export type ScriptReviewInput = z.output<typeof ScriptReviewInputSchema>;

export const ScriptReviewProblemSchema = z.strictObject({
  area: z.enum(SCRIPT_REVIEW_AREAS),
  sceneNumber: z.number().int().min(1).nullable(),
  problem: z.string().trim().min(1).max(300),
  suggestion: z.string().trim().min(1).max(300),
  severity: z.enum(["major", "minor"]),
});
export const ScriptReviewOutputSchema = z.strictObject({
  summary: z.string().trim().min(1).max(600),
  problems: z.array(ScriptReviewProblemSchema).max(SCRIPT_REVIEW_MAX_PROBLEMS),
});
export type ScriptReviewOutput = z.output<typeof ScriptReviewOutputSchema>;
