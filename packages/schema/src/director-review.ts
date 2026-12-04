// Director review (V12-T05, Q-V12-2, Q-V12-6, DL-118): one Claude pass over the whole film returning one batched fix list. It changes nothing.
import * as z from "zod";
import { FilmBriefSchema } from "./film-brief";
import { MUSIC_STATES } from "./sound-plan";

export const DIRECTOR_REVIEW_AREAS = ["story", "shots", "sound", "pacing", "rights"] as const;
export const DIRECTOR_REVIEW_MAX_FIXES = 30;
export const DIRECTOR_REVIEW_MAX_SCENES = 80;

const FindingSchema = z.strictObject({ area: z.enum(["coverage", "sound", "pacing"]), message: z.string() });

/** `director.review` step input: the film's context, no script text and no frames. */
export const DirectorReviewInputSchema = z.strictObject({
  nodeId: z.string(),
  brief: FilmBriefSchema.nullable(),
  videoType: z.string(),
  profile: z.strictObject({
    soundRules: z.array(z.string()),
    shotRules: z.array(z.string()),
    pacing: z.record(z.string(), z.number().nullable()),
    checks: z.array(z.string()),
  }),
  /** At most 80 scenes by `order_key`; `scenesNotShown` counts the rest. */
  scenes: z
    .array(
      z.strictObject({
        sceneId: z.string(),
        slugline: z.string().nullable(),
        summary: z.string().nullable(),
        planIntent: z.string().nullable(),
        sound: z.strictObject({ ambience: z.string(), musicState: z.enum(MUSIC_STATES), silenceCount: z.number().int() }).nullable(),
        failedReviewCount: z.number().int(),
      }),
    )
    .max(DIRECTOR_REVIEW_MAX_SCENES),
  scenesNotShown: z.number().int().min(0),
  findings: z.array(FindingSchema),
  /** Every scene and shot id of the film, for `postValidate`. */
  sceneIds: z.array(z.string()),
  shotIds: z.array(z.string()),
});
export type DirectorReviewInput = z.output<typeof DirectorReviewInputSchema>;

export const DirectorReviewFixSchema = z.strictObject({
  area: z.enum(DIRECTOR_REVIEW_AREAS),
  target: z.strictObject({ kind: z.enum(["film", "scene", "shot"]), id: z.string().nullable() }),
  problem: z.string().trim().min(1).max(300),
  fix: z.string().trim().min(1).max(300),
  severity: z.enum(["major", "minor"]),
});
export const DirectorReviewOutputSchema = z.strictObject({
  summary: z.string().trim().min(1).max(600),
  fixes: z.array(DirectorReviewFixSchema).max(DIRECTOR_REVIEW_MAX_FIXES),
});
export type DirectorReviewOutput = z.output<typeof DirectorReviewOutputSchema>;
