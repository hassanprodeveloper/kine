// `scene.splitShots` contract (08 §7, S2-T13, W20): one approved scene -> an ordered list of shots, each with a duration
// and the prompt text. Every object closed (`additionalProperties: false`), like `script.extract`. The duration limit
// depends on the video model chosen for the project (A-15), so it travels in the input and is checked in code.
import * as z from "zod";

export const SplitShotsInputSchema = z.strictObject({
  sceneId: z.string(),
  /** The Shots node the result is written to (`scene.shots_node_id`). */
  nodeId: z.string(),
  slugline: z.string().nullable(),
  summary: z.string().nullable(),
  /** The scene's own text from the approved script (`scene.text`). */
  text: z.string().nullable(),
  /** Longest allowed shot in seconds, from the video model manifests (A-15); `null` when no manifest bounds it. */
  maxDurationSec: z.number().nullable(),
});
export type SplitShotsInput = z.infer<typeof SplitShotsInputSchema>;

export const SplitShotSchema = z.strictObject({
  order: z.number().int().min(1),
  durationSec: z.number().int().min(1),
  prompt: z.string().min(1),
  /** The shot continues from the previous one (A-7): its start frame is the last frame of the previous shot. */
  chainPrev: z.boolean(),
});
export type SplitShot = z.infer<typeof SplitShotSchema>;

export const SplitShotsOutputSchema = z.strictObject({
  shots: z.array(SplitShotSchema).min(1),
});
export type SplitShotsOutput = z.infer<typeof SplitShotsOutputSchema>;
