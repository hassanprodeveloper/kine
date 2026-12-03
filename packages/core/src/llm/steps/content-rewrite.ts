// `content.rewrite` (V14-T10, 08 §7, 09 error taxonomy): after a provider answered `content_rejected`, Claude proposes a
// rewritten spec and prompt that keep the intent and drop what the filter probably objected to. Nothing is stored or submitted
// by the step; the user edits or accepts the proposal and presses Generate.
import * as z from 'zod';
import { ContentRewriteOutputSchema, type ContentRewriteOutput } from '@kine/schema';
import { defineStep } from './define';

export const CONTENT_REWRITE_STEP_ID = 'content.rewrite';

export interface ContentRewriteInput {
  nodeId: string;
  /** `shot.spec_json`, verbatim. */
  specJson: string;
  /** The text that was rejected. */
  prompt: string;
  /** The provider's rejection message, already scrubbed. */
  rejection: string;
}

const InputSchema: z.ZodType<ContentRewriteInput> = z.strictObject({ nodeId: z.string(), specJson: z.string(), prompt: z.string(), rejection: z.string() });

const INSTRUCTIONS = `A video or image provider rejected a shot's prompt on content grounds. Rewrite the shot so a content filter is likely to accept it, keeping the story intent and the film's visual style.

Return one JSON object that matches the schema: spec (the complete shot spec, same fields as the input spec), prompt (the rewritten text to send), and changeNote (one or two sentences saying what you changed and why). Change only what the rejection makes necessary.`;

export const step = defineStep<ContentRewriteInput, ContentRewriteOutput>({
  id: CONTENT_REWRITE_STEP_ID,
  scope: 'film',
  input: InputSchema,
  output: ContentRewriteOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input) => ({
    user: [`Spec (spec_json): ${input.specJson}`, `Rejected prompt: ${input.prompt}`, `Provider message: ${input.rejection}`].join('\n'),
  }),
  effort: 'medium',
  maxTurns: 3,
});
