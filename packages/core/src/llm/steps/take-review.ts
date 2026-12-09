// `take.review` (V9-T02, 08 §7): Claude scores one shot video take on the five rubric axes against the shot spec, the prompt that was
// sent and the locked sheets, and names each problem as an issue the revise path can use. Runs only when the user presses Review (DL-50).
// Tools Read, Glob, Grep; the command stores the issues and the review record, the step stores nothing. Film scope.
import * as z from 'zod';
import { RUBRIC_AXES, ShotCutSchema, ShotSpecSchema, TakeReviewOutputSchema, type ShotCut, type ShotSpec, type TakeReviewOutput } from '@kine/schema';
import { defineStep } from './define';

export const TAKE_REVIEW_STEP_ID = 'take.review';

export interface TakeReviewInput {
  nodeId: string;
  shotSpec: ShotSpec;
  cuts: ShotCut[];
  /** The prompt the take was generated from (`request_json.prompt`). */
  sentPrompt: string;
  rubric: Record<(typeof RUBRIC_AXES)[number], string>;
  /** The sampled frames of the video, in time order. */
  attachments: { relPath: string; mime: string; purpose: string }[];
  /** Locked sheets of the shot's subjects (paths relative to the project root). */
  sheets: { subject: string; relPath: string }[];
}

const InputSchema: z.ZodType<TakeReviewInput> = z.strictObject({
  nodeId: z.string(),
  shotSpec: ShotSpecSchema,
  cuts: z.array(ShotCutSchema),
  sentPrompt: z.string(),
  rubric: z.strictObject({ identity: z.string(), action: z.string(), camera: z.string(), look: z.string(), technical: z.string() }),
  attachments: z.array(z.strictObject({ relPath: z.string(), mime: z.string(), purpose: z.string() })),
  sheets: z.array(z.strictObject({ subject: z.string(), relPath: z.string() })),
});

const INSTRUCTIONS = `You review one generated video take of a film production tool against what was asked for.

The attached images are frames sampled in time order from the video. The shot spec, the cuts and the prompt that was sent say what the shot should show. Locked reference sheets of the subjects are listed by path; read them to judge identity. The rubric defines five axes scored 1 to 5.
Return one JSON object that matches the schema:
- scores: an integer 1 to 5 for each axis, judged from what is visible in the frames.
- issues: one entry per real problem, with the axis it belongs to, a category, a severity (low, medium or high), a description of what you see, a fixInstruction (a short, concrete change to make when revising; prefer a specific change over a general wish), the likelyCause (prompt, reference, model_limit or random), and frame (the 1-based number of the attached frame that shows it) when one frame shows it. An axis scored below 3 needs at least one issue on it.
- summary: one or two sentences.
Never invent a problem the frames do not show. Report only what you can see.`;

export const step = defineStep<TakeReviewInput, TakeReviewOutput>({
  id: TAKE_REVIEW_STEP_ID,
  scope: 'film',
  session: 'fresh',
  input: InputSchema,
  output: TakeReviewOutputSchema,
  instructions: INSTRUCTIONS,
  requires: { vision: true },
  buildContext: (input) => ({
    user: [
      `Shot spec: ${JSON.stringify(input.shotSpec)}`,
      `Cuts: ${JSON.stringify(input.cuts)}`,
      `Prompt that was sent: ${input.sentPrompt}`,
      `Rubric:\n${RUBRIC_AXES.map((a) => `- ${input.rubric[a]}`).join('\n')}`,
      input.sheets.length === 0 ? null : `Locked sheets of the subjects:\n${input.sheets.map((s) => `- ${s.subject}: ${s.relPath}`).join('\n')}`,
      `Attached (${input.attachments.length}): ${input.attachments.map((a) => `${a.relPath} (${a.purpose})`).join(', ')}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n'),
    attachments: input.attachments,
  }),
  effort: 'medium',
  maxTurns: 8,
});

