// `studio.refinePrompt` contract (16 §7, H8): Claude rewrites a studio prompt for the chosen model. Closed objects.
import * as z from "zod";

export const StudioRefinePromptInputSchema = z.strictObject({
  /** The studio card's node: the run is recorded on it. */
  nodeId: z.string(),
  prompt: z.string().trim().min(1),
  modality: z.enum(["image", "video"]),
  /** Model capability card (08 §9): prompt limits, reference syntax, durations, ratios, frames, audio, negative mode. */
  capabilities: z.strictObject({
    modelId: z.string(),
    promptMaxChars: z.number().int().positive(),
    promptRecommendedChars: z.number().int().positive().optional(),
    referenceSyntax: z.string().optional(),
    negativeMode: z.string().optional(),
    notes: z.array(z.string()).optional(),
  }),
  options: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  references: z.array(z.strictObject({ kind: z.enum(["image", "video", "audio"]), role: z.string() })),
});
export type StudioRefinePromptInput = z.infer<typeof StudioRefinePromptInputSchema>;

export const StudioRefinePromptOutputSchema = z.strictObject({
  prompt: z.string().trim().min(1),
  negativePrompt: z.string().optional(),
  charCount: z.number().int().nonnegative(),
  notes: z.string().optional(),
});
export type StudioRefinePromptOutput = z.infer<typeof StudioRefinePromptOutputSchema>;
