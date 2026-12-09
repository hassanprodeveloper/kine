// `preflight.check` (V14-T10, 08 §7, DL-10, DL-50): Claude reads one shot's spec and prompt against the film guide and
// looks for contradictions, content-filter risk and continuity breaks. Runs only when the user presses Check. It never blocks:
// it returns advice. Nothing is stored by the step; the result is read from the run (`llm.runResult`).
import * as z from 'zod';
import { PreflightCheckOutputSchema, type PreflightCheckOutput } from '@kine/schema';
import { defineStep } from './define';

export const PREFLIGHT_CHECK_STEP_ID = 'preflight.check';

export interface PreflightCheckInput {
  nodeId: string;
  shotId: string;
  /** `shot.spec_json`, verbatim. */
  specJson: string;
  /** The text a provider would get: `prompt_override`, else the spec's action; may be empty. */
  prompt: string;
  /** Names of the subjects with a look on this shot. */
  subjects: string[];
}

const InputSchema: z.ZodType<PreflightCheckInput> = z.strictObject({
  nodeId: z.string(),
  shotId: z.string(),
  specJson: z.string(),
  prompt: z.string(),
  subjects: z.array(z.string()),
});

const INSTRUCTIONS = `You check one shot of a film before the user generates it.

Compare the shot's spec and prompt with the film guide and the visual style above. Look for three kinds of problem:
- context_conflict: the shot contradicts the film guide, the style or another field of the spec.
- content_risk: wording a video or image provider's content filter is likely to reject.
- continuity: the shot breaks continuity with the subjects it names.
Return one JSON object that matches the schema: ok (true when you found nothing), and issues, each with a type, a severity (low, medium or high), a short note, and the spec field it concerns when there is one. Report only real problems. You give advice; you never block.`;

export const step = defineStep<PreflightCheckInput, PreflightCheckOutput>({
  id: PREFLIGHT_CHECK_STEP_ID,
  scope: 'film',
  session: 'fresh',
  input: InputSchema,
  output: PreflightCheckOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [
      `Shot: ${input.shotId}`,
      `Spec (spec_json): ${input.specJson}`,
      `Prompt: ${input.prompt === '' ? '(none written yet)' : input.prompt}`,
      input.subjects.length === 0 ? null : `Subjects on this shot: ${input.subjects.join(', ')}`,
    ]
      .filter((l): l is string => l !== null)
      .join('\n'),
  }),
  effort: 'medium',
  maxTurns: 4,
});
