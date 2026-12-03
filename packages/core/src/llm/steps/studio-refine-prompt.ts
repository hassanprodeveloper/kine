// `studio.refinePrompt` (16 §7, H8, DL-42): Claude rewrites a studio prompt for the chosen model. No film context.
// On timeout, invalid output, failure or an unavailable backend the caller sends the raw prompt: `refineFallback`
// gives the state and the note the card shows.
import { StudioRefinePromptInputSchema, StudioRefinePromptOutputSchema, type StudioRefinePromptInput, type StudioRefinePromptOutput } from '@kine/schema';
import type { StepRunResult } from '../runner';
import { defineStep } from './define';

export const STUDIO_REFINE_PROMPT_STEP_ID = 'studio.refinePrompt';
export const STUDIO_REFINE_TIMEOUT_MS = 60_000;

const INSTRUCTIONS = `You refine the prompt a user wrote for an image or video generation model.

Read the request the user sends and return one JSON object that matches the schema:
- prompt: the refined prompt. Keep the user's intent and every concrete detail. Add cinematographic precision (subject, action, camera, lens, lighting, mood) suited to the modality. Stay within the model's maximum prompt length. Use the model's reference syntax for the listed references. Invent no characters, brands or text the user did not ask for.
- negativePrompt: only when the model's negative mode allows one.
- charCount: the character count of prompt.
- notes: optional, one short line on what you changed.`;

export const step = defineStep<StudioRefinePromptInput, StudioRefinePromptOutput>({
  id: STUDIO_REFINE_PROMPT_STEP_ID,
  scope: 'studio',
  input: StudioRefinePromptInputSchema,
  output: StudioRefinePromptOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => {
    const c = input.capabilities;
    const opts = Object.entries(input.options).map(([k, v]) => `${k}=${String(v)}`);
    const lines = [
      `Modality: ${input.modality}`,
      `Model: ${c.modelId}`,
      `Maximum prompt length: ${c.promptMaxChars} characters`,
      c.promptRecommendedChars === undefined ? null : `Recommended prompt length: ${c.promptRecommendedChars} characters`,
      c.referenceSyntax === undefined ? null : `Reference syntax: ${c.referenceSyntax}`,
      c.negativeMode === undefined ? null : `Negative prompt mode: ${c.negativeMode}`,
      ...(c.notes ?? []).map((n) => `Model note: ${n}`),
      opts.length === 0 ? null : `Options: ${opts.join(', ')}`,
      input.references.length === 0 ? null : `References: ${input.references.map((r) => `${r.kind} (${r.role})`).join(', ')}`,
      `User prompt:\n${input.prompt}`,
    ];
    return { user: lines.filter((l): l is string => l !== null).join('\n') };
  },
  postValidate: (out, input) =>
    out.prompt.length > input.capabilities.promptMaxChars ? [`prompt is ${out.prompt.length} characters; the maximum is ${input.capabilities.promptMaxChars}`] : [],
  effort: 'medium',
  maxTurns: 3,
  timeoutMs: STUDIO_REFINE_TIMEOUT_MS,
});

export type RefineFallback =
  | { state: 'done'; prompt: string; negativePrompt?: string }
  | { state: 'skipped' | 'failed'; prompt: string; note: string };

/** Spec 16 §7: a refinement that did not succeed sends the raw prompt and says why (H8 card note). */
export function refineFallback(raw: string, result: StepRunResult<StudioRefinePromptOutput>): RefineFallback {
  if (result.ok) return { state: 'done', prompt: result.output.prompt, ...(result.output.negativePrompt === undefined ? {} : { negativePrompt: result.output.negativePrompt }) };
  const code = result.error.code;
  if (code === 'llm_timeout') return { state: 'failed', prompt: raw, note: 'Refinement timed out' };
  if (result.outcome === 'paused' || result.outcome === 'rejected' || code === 'llm_not_installed' || code === 'llm_signed_out') {
    return { state: 'skipped', prompt: raw, note: 'Claude unavailable' };
  }
  if (code === 'llm_invalid_output') return { state: 'failed', prompt: raw, note: 'Refinement returned an invalid result' };
  if (result.outcome === 'interrupted') return { state: 'failed', prompt: raw, note: 'Refinement interrupted' };
  return { state: 'failed', prompt: raw, note: 'Refinement failed' };
}
